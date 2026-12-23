/** @module JSON-RPC 2.0 over one websocket: request/response matching, timeouts and notifications. */

/** What a socket reports besides responses. */
export interface SocketEvents {
	/** A message without an id. */
	onNotification(method: string, params: unknown[]): void;
	/** The connection ended without {@link JsonRpcSocket.close} being called. */
	onDrop(): void;
}

interface Pending {
	resolve: (result: unknown) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout>;
}

interface Message {
	id?: number;
	result?: unknown;
	error?: { message?: string };
	method?: string;
	params?: unknown[];
}

/** One connection attempt and its life; not reusable after it has closed. */
export class JsonRpcSocket {
	private socket: WebSocket | null = null;
	private readonly pending = new Map<number, Pending>();
	private nextId = 1;
	private cancelOpening = () => {};

	/**
	 * @param url - Websocket address.
	 * @param events - Callbacks.
	 */
	constructor(
		private readonly url: string,
		private readonly events: SocketEvents
	) {}

	/**
	 * @param timeoutMs - How long to wait for the connection.
	 * @returns Resolves once open.
	 * @throws If the address is unusable, refused or too slow.
	 */
	open(timeoutMs: number): Promise<void> {
		return new Promise((resolve, reject) => {
			const socket = new WebSocket(this.url);
			this.socket = socket;
			let opened = false;
			const fail = (reason: string) => {
				clearTimeout(timer);
				this.close();
				reject(new Error(reason));
			};
			const timer = setTimeout(() => fail('connection timed out'), timeoutMs);
			this.cancelOpening = () => {
				clearTimeout(timer);
				reject(new Error('disconnected'));
			};
			socket.onopen = () => {
				opened = true;
				clearTimeout(timer);
				resolve();
			};
			socket.onmessage = (event) => this.receive(String(event.data));
			socket.onerror = () => {
				if (!opened) fail('could not connect');
			};
			socket.onclose = () => {
				if (!opened) return fail('could not connect');
				this.abandon();
				this.events.onDrop();
			};
		});
	}

	/**
	 * @param method - RPC method.
	 * @param params - Its parameters.
	 * @param timeoutMs - Give up after this long.
	 * @returns The result member of the response.
	 * @throws On an error response, a dropped connection or a timeout.
	 */
	request(method: string, params: object, timeoutMs: number): Promise<unknown> {
		const socket = this.socket;
		if (!socket || socket.readyState !== WebSocket.OPEN)
			return Promise.reject(new Error('not connected'));
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`${method} timed out`));
			}, timeoutMs);
			this.pending.set(id, { resolve, reject, timer });
			socket.send(JSON.stringify({ jsonrpc: '2.0', method, params, id }));
		});
	}

	/** Closes deliberately: pending requests are rejected, {@link SocketEvents.onDrop} is not called. */
	close(): void {
		this.cancelOpening();
		const socket = this.socket;
		if (socket) {
			socket.onopen = socket.onmessage = socket.onclose = null;
			socket.onerror = () => {};
			socket.close();
		}
		this.abandon();
	}

	private abandon(): void {
		this.socket = null;
		for (const { reject, timer } of this.pending.values()) {
			clearTimeout(timer);
			reject(new Error('disconnected'));
		}
		this.pending.clear();
	}

	private receive(data: string): void {
		let message: Message;
		try {
			message = JSON.parse(data) as Message;
		} catch {
			return;
		}
		if (message.id === undefined) {
			if (message.method) this.events.onNotification(message.method, message.params ?? []);
			return;
		}
		const waiting = this.pending.get(message.id);
		if (!waiting) return;
		this.pending.delete(message.id);
		clearTimeout(waiting.timer);
		if (message.error) waiting.reject(new Error(message.error.message ?? 'request failed'));
		else waiting.resolve(message.result);
	}
}
