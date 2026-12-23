/** @module A Moonraker websocket server on localhost, standing in for a Klipper printer. */
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

type Objects = Record<string, Record<string, unknown>>;

/** Height of the bed where the probe touches, in printer mm (the fake has no probe offset). */
export type Surface = (x: number, y: number) => number;

const warped: Surface = (x, y) =>
	-0.2 * Math.exp(-(((x - 5) / 40) ** 2)) -
	0.1 * Math.exp(-((x - 150) ** 2 + (y - 160) ** 2) / 1600) +
	0.0002 * x;

export class FakeMoonraker {
	/** Every request received, in order. */
	readonly calls: { method: string; params: Record<string, unknown> }[] = [];
	surface = warped;
	/** How long a probe takes; zero for the tests. */
	probeDelayMs = 0;
	/** Klipper's parsed configuration. */
	config: Objects = { bltouch: { x_offset: 0, y_offset: 0 } };
	mesh: Record<string, unknown> = { profile_name: '', probed_matrix: [[]] };
	/** Makes `server.info` fail with this message. */
	refusal = '';
	private readonly status: Objects = {
		webhooks: { state: 'ready', state_message: 'Printer is ready' },
		toolhead: {
			homed_axes: '',
			position: [0, 0, 10, 0],
			axis_minimum: [0, 0, 0, 0],
			axis_maximum: [235, 235, 250, 0]
		},
		heater_bed: { temperature: 20, target: 0 },
		print_stats: { state: 'standby' },
		idle_timeout: { state: 'Ready' }
	};
	private heldProbes: (() => void)[] | null = null;
	private heldGreetings: (() => void)[] | null = null;

	private constructor(private readonly server: WebSocketServer) {
		server.on('connection', (socket) =>
			socket.on('message', (data) => this.receive(socket, String(data)))
		);
	}

	static async start(port = 0): Promise<FakeMoonraker> {
		const server = new WebSocketServer({ port, host: '127.0.0.1' });
		await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
		return new FakeMoonraker(server);
	}

	/** The address to type into the app. */
	get host(): string {
		return `127.0.0.1:${(this.server.address() as AddressInfo).port}`;
	}

	get scripts(): string[] {
		return this.calls
			.filter((call) => call.method === 'printer.gcode.script')
			.map((call) => String(call.params.script));
	}

	get probeCount(): number {
		return this.scripts.filter((script) => script.includes('PROBE')).length;
	}

	called(method: string): number {
		return this.calls.filter((call) => call.method === method).length;
	}

	/** Changes Klipper status objects and notifies the app. */
	update(change: Objects): void {
		for (const [name, fields] of Object.entries(change))
			this.status[name] = { ...this.status[name], ...fields };
		this.notify('notify_status_update', change);
	}

	/** Leaves probe commands unanswered until the returned function is called. */
	holdProbes(): () => void {
		this.heldProbes = [];
		return () => {
			const held = this.heldProbes ?? [];
			this.heldProbes = null;
			for (const answer of held) answer();
		};
	}

	/** Drops every connection and does not greet new ones until the returned function is called. */
	drop(): () => void {
		this.heldGreetings = [];
		for (const client of this.server.clients) client.terminate();
		return () => {
			const held = this.heldGreetings ?? [];
			this.heldGreetings = null;
			for (const answer of held) answer();
		};
	}

	async close(): Promise<void> {
		for (const client of this.server.clients) client.terminate();
		await new Promise((resolve) => this.server.close(resolve));
	}

	private notify(method: string, ...params: unknown[]): void {
		for (const client of this.server.clients)
			client.send(JSON.stringify({ jsonrpc: '2.0', method, params }));
	}

	private receive(socket: WebSocket, data: string): void {
		const { id, method, params } = JSON.parse(data);
		this.calls.push({ method, params });
		const reply = (body: object) => socket.send(JSON.stringify({ jsonrpc: '2.0', id, ...body }));
		const answer = () => {
			if (method === 'server.info' && this.refusal) reply({ error: { message: this.refusal } });
			else reply({ result: this.handle(method, params) });
		};
		if (method === 'server.info' && this.heldGreetings) this.heldGreetings.push(answer);
		else if (this.heldProbes && String(params.script).includes('PROBE'))
			this.heldProbes.push(answer);
		else if (this.probeDelayMs && String(params.script).includes('PROBE'))
			setTimeout(answer, this.probeDelayMs);
		else answer();
	}

	private handle(method: string, params: { script?: string }): unknown {
		if (method === 'server.info') return { klippy_state: 'ready' };
		if (method === 'printer.objects.subscribe') return { status: this.status };
		if (method === 'printer.objects.query')
			return { status: { configfile: { settings: this.config }, bed_mesh: this.mesh } };
		if (method === 'printer.gcode.script') this.run(params.script ?? '');
		return 'ok';
	}

	private run(script: string): void {
		if (script === 'G28') this.update({ toolhead: { homed_axes: 'xyz' } });
		if (!script.includes('PROBE')) return;
		const [, x, y] = script.match(/X([\d.]+) Y([\d.]+)/)!;
		const z = this.surface(Number(x), Number(y));
		this.notify('notify_gcode_response', `// probe at ${x},${y} is z=${z.toFixed(6)}`);
	}
}
