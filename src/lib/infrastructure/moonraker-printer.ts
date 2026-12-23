/** @module {@link PrinterPort} over Moonraker's websocket JSON-RPC, reconnecting after a drop. */
import type { NoticePort } from '../application/ports/notice-port.ts';
import type {
	ConnectionState,
	GcodeOptions,
	PrinterPort,
	PrinterStatus,
	Unsubscribe
} from '../application/ports/printer-port.ts';
import { JsonRpcSocket } from './json-rpc-socket.ts';
import {
	mergeObjects,
	SUBSCRIBED_OBJECTS,
	toPrinterStatus,
	type KlipperObjects
} from './moonraker-status.ts';

/** Waiting times of the adapter. */
export interface MoonrakerTimings {
	connectMs: number;
	/** Queries, subscriptions and the emergency stop. */
	requestMs: number;
	/** G-code without its own {@link GcodeOptions.timeoutMs}. */
	gcodeMs: number;
	/** Pauses before successive reconnection attempts; the last one repeats. */
	reconnectDelaysMs: readonly number[];
}

const DEFAULT_TIMINGS: MoonrakerTimings = {
	connectMs: 10_000,
	requestMs: 10_000,
	gcodeMs: 2 * 60_000,
	reconnectDelaysMs: [1_000, 2_000, 5_000, 10_000]
};

const TEMPERATURE_REPORT = /^\s*(ok\s*)?[BT]\d*:/;

/**
 * @param host - `host[:port]` as typed, optionally with a `ws://`, `wss://`, `http://` or `https://`
 * scheme.
 * @returns The websocket address of Moonraker there.
 */
export function moonrakerUrl(host: string): string {
	const address = host.replace(/\/+$/, '').replace(/^http/i, 'ws');
	return `${/^wss?:\/\//i.test(address) ? '' : 'ws://'}${address}/websocket`;
}

/** A Klipper printer behind Moonraker. */
export class MoonrakerPrinter implements PrinterPort {
	connectionState: ConnectionState = 'disconnected';
	private readonly timings: MoonrakerTimings;
	private socket: JsonRpcSocket | null = null;
	private objects: KlipperObjects = {};
	private retry: ReturnType<typeof setTimeout> | undefined;
	private readonly statusListeners = new Set<() => void>();
	private readonly outputListeners = new Set<(line: string) => void>();

	/**
	 * @param notices - Receives G-code responses and connection events.
	 * @param timings - Overrides of the waiting times.
	 */
	constructor(
		private readonly notices: NoticePort,
		timings: Partial<MoonrakerTimings> = {}
	) {
		this.timings = { ...DEFAULT_TIMINGS, ...timings };
	}

	async connect(host: string): Promise<void> {
		this.disconnect();
		this.setState('connecting');
		const socket = this.createSocket(host);
		try {
			await this.startSession(socket);
		} catch (error) {
			socket.close();
			if (this.socket === socket) {
				this.disconnect();
				const origin = globalThis.location?.origin ?? 'unknown';
				this.notices.notify(
					`websocket error: is ${host} right, and does Moonraker trust this page's origin (${origin})? Add the origin to cors_domains in moonraker.conf.`
				);
			}
			throw error;
		}
	}

	disconnect(): void {
		clearTimeout(this.retry);
		this.socket?.close();
		this.socket = null;
		this.objects = {};
		this.setState('disconnected');
	}

	status(): PrinterStatus {
		return this.connectionState === 'connected' ? toPrinterStatus(this.objects) : {};
	}

	onStatusChange(listener: () => void): Unsubscribe {
		this.statusListeners.add(listener);
		return () => this.statusListeners.delete(listener);
	}

	async sendGcode(script: string, options?: GcodeOptions): Promise<void> {
		const timeout = options?.timeoutMs ?? this.timings.gcodeMs;
		await this.request('printer.gcode.script', { script }, timeout);
	}

	onGcodeOutput(listener: (line: string) => void): Unsubscribe {
		this.outputListeners.add(listener);
		return () => this.outputListeners.delete(listener);
	}

	async queryObjects(objects: Record<string, string[]>): Promise<Record<string, unknown>> {
		const result = await this.request('printer.objects.query', { objects });
		return (result as { status: Record<string, unknown> }).status;
	}

	async emergencyStop(): Promise<void> {
		await this.request('printer.emergency_stop', {});
	}

	private request(method: string, params: object, timeoutMs = this.timings.requestMs) {
		if (!this.socket) return Promise.reject(new Error('not connected'));
		return this.socket.request(method, params, timeoutMs);
	}

	private createSocket(host: string): JsonRpcSocket {
		const socket: JsonRpcSocket = new JsonRpcSocket(moonrakerUrl(host), {
			onNotification: (method, params) => this.handle(method, params),
			onDrop: () => {
				if (this.socket !== socket || this.connectionState !== 'connected') return;
				this.notices.notify('disconnected');
				this.objects = {};
				this.setState('connecting');
				this.scheduleReconnect(host, 0);
			}
		});
		this.socket = socket;
		return socket;
	}

	private async startSession(socket: JsonRpcSocket): Promise<void> {
		await socket.open(this.timings.connectMs);
		const info = (await socket.request('server.info', {}, this.timings.requestMs)) as {
			klippy_state?: string;
		};
		try {
			await this.subscribe();
		} catch (error) {
			// Without Klipper there is nothing to subscribe to yet; notify_klippy_ready retries.
			if (!info.klippy_state || info.klippy_state === 'ready') throw error;
			this.objects = { webhooks: { state: info.klippy_state } };
		}
		if (this.socket !== socket) throw new Error('disconnected');
		this.setState('connected');
	}

	private async subscribe(): Promise<void> {
		const result = await this.request('printer.objects.subscribe', { objects: SUBSCRIBED_OBJECTS });
		this.objects = mergeObjects(this.objects, (result as { status: unknown }).status);
		this.announce();
	}

	private scheduleReconnect(host: string, attempt: number): void {
		const delays = this.timings.reconnectDelaysMs;
		this.retry = setTimeout(
			async () => {
				const socket = this.createSocket(host);
				try {
					await this.startSession(socket);
					this.notices.notify(`reconnected to ${host}`);
				} catch {
					socket.close();
					if (this.socket === socket) this.scheduleReconnect(host, attempt + 1);
				}
			},
			delays[Math.min(attempt, delays.length - 1)]
		);
	}

	private handle(method: string, params: unknown[]): void {
		if (method === 'notify_status_update') {
			this.objects = mergeObjects(this.objects, params[0]);
			this.announce();
		} else if (method === 'notify_gcode_response') this.output(String(params[0]));
		else if (method.startsWith('notify_klippy')) this.klippyEvent(method);
	}

	private output(line: string): void {
		if (!TEMPERATURE_REPORT.test(line)) this.notices.notify(line);
		for (const listener of this.outputListeners) listener(line);
	}

	/** Moonraker drops subscriptions when Klipper restarts, so the state has to be followed here. */
	private klippyEvent(method: string): void {
		this.notices.notify(method);
		if (method === 'notify_klippy_ready')
			this.subscribe().catch((error: Error) =>
				this.notices.notify(`ERROR: status subscription failed: ${error.message}`)
			);
		else {
			const state = method.replace('notify_klippy_', '');
			this.objects = mergeObjects(this.objects, { webhooks: { state, state_message: '' } });
			this.announce();
		}
	}

	private setState(state: ConnectionState): void {
		this.connectionState = state;
		this.announce();
	}

	private announce(): void {
		for (const listener of this.statusListeners) listener();
	}
}
