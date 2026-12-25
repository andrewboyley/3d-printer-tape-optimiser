/** @module A Moonraker websocket server on localhost, standing in for a Klipper printer. */
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

type Objects = Record<string, Record<string, unknown>>;
type Wanted = Record<string, string[]>;

/** As Moonraker sends: only the objects and fields asked for. */
const only = (change: Objects, wanted: Wanted): Objects =>
	Object.fromEntries(
		Object.entries(change)
			.filter(([name]) => name in wanted)
			.map(([name, fields]) => [
				name,
				Object.fromEntries(Object.entries(fields).filter(([field]) => wanted[name].includes(field)))
			])
	);

/** Height of the bed where the probe touches, in printer mm (the fake has no probe offset). */
export type Surface = (x: number, y: number) => number;

const warped: Surface = (x, y) =>
	-0.2 * Math.exp(-(((x - 5) / 40) ** 2)) -
	0.1 * Math.exp(-((x - 150) ** 2 + (y - 160) ** 2) / 1600) +
	0.0002 * x;

const RESTART_PAUSE_MS = 100;

const CALIBRATED = {
	profile_name: 'default',
	mesh_min: [10, 10],
	mesh_max: [200, 200],
	probed_matrix: [
		[0, 0.1, 0],
		[0, 0.2, 0],
		[0, 0.1, 0]
	]
};

export class FakeMoonraker {
	/** Every request received, in order. */
	readonly calls: { method: string; params: Record<string, unknown> }[] = [];
	surface = warped;
	/** How long a probe takes; zero for the tests. */
	probeDelayMs = 0;
	/** Klipper's parsed configuration. */
	config: Objects = { bltouch: { x_offset: 0, y_offset: 0 } };
	/** Makes `server.info` fail with this message. */
	refusal = '';
	/** What Klipper says instead of becoming ready after a firmware restart. */
	restartFailure = '';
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
	/** What each client has subscribed to. */
	private readonly subscriptions = new Map<WebSocket, Wanted>();
	private heldProbes: (() => void)[] | null = null;
	private held = 'PROBE';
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

	/** The `bed_mesh` object; setting it is what Klipper does when a mesh is made or saved. */
	set mesh(value: Record<string, unknown>) {
		this.update({ bed_mesh: value });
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
		for (const [client, wanted] of this.subscriptions)
			this.send(client, 'notify_status_update', only(change, wanted));
	}

	/** Leaves scripts containing `command` unanswered until the returned function is called. */
	holdProbes(command = 'PROBE'): () => void {
		this.held = command;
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
		for (const client of this.server.clients) this.send(client, method, ...params);
	}

	private send(client: WebSocket, method: string, ...params: unknown[]): void {
		if (client.readyState === client.OPEN)
			client.send(JSON.stringify({ jsonrpc: '2.0', method, params }));
	}

	private receive(socket: WebSocket, data: string): void {
		const { id, method, params } = JSON.parse(data);
		this.calls.push({ method, params });
		const reply = (body: object) => socket.send(JSON.stringify({ jsonrpc: '2.0', id, ...body }));
		const answer = () => {
			if (method === 'server.info' && this.refusal) reply({ error: { message: this.refusal } });
			else reply({ result: this.handle(socket, method, params) });
		};
		if (method === 'server.info' && this.heldGreetings) this.heldGreetings.push(answer);
		else if (this.heldProbes && String(params.script).includes(this.held))
			this.heldProbes.push(answer);
		else if (this.probeDelayMs && String(params.script).includes('PROBE'))
			setTimeout(answer, this.probeDelayMs);
		// A dwell is answered when it is over, as Klipper does (within its 1 s buffer).
		else if (String(params.script).startsWith('G4 P'))
			setTimeout(answer, Number(String(params.script).slice(4)));
		else answer();
	}

	private handle(
		socket: WebSocket,
		method: string,
		params: { script?: string; objects?: Wanted }
	): unknown {
		const { state, state_message } = this.status.webhooks;
		if (method === 'server.info') return { klippy_state: state };
		if (method === 'printer.info') return { state, state_message };
		if (method === 'printer.objects.subscribe') {
			this.subscriptions.set(socket, params.objects ?? {});
			return { status: this.subscription(params) };
		}
		if (method === 'printer.objects.query') {
			const known = { ...this.status, configfile: { settings: this.config } };
			return { status: only(known, params.objects ?? {}) };
		}
		if (method === 'server.temperature_store') return { heater_bed: this.bedStore };
		if (method === 'printer.gcode.script') this.run(params.script ?? '');
		if (method === 'printer.firmware_restart') setTimeout(() => this.restart(), RESTART_PAUSE_MS);
		if (method === 'printer.emergency_stop') this.shutdown('Shutdown due to webhooks request');
		return 'ok';
	}

	/** As Klipper answers: a field of an object it does not have is `null`. */
	private subscription({ objects = {} }: { objects?: Record<string, string[]> }): object {
		return Object.fromEntries(
			Object.entries(objects).map(([name, fields]) => [
				name,
				Object.fromEntries(fields.map((field) => [field, this.status[name]?.[field] ?? null]))
			])
		);
	}

	/** Gives the printer a gantry that is not level yet. */
	addGantry(name: 'quad_gantry_level' | 'z_tilt'): void {
		this.status[name] = { applied: false };
	}

	/** Gives the printer a `[bed_mesh]` section with no mesh loaded, as after a restart. */
	addBedMesh(profiles: Record<string, unknown> = {}): void {
		this.mesh = {
			profile_name: '',
			mesh_min: [0, 0],
			mesh_max: [0, 0],
			probed_matrix: [[]],
			profiles
		};
	}

	/** Moonraker's temperature store for the bed: one sample a second, oldest first. */
	private bedStore = { temperatures: [] as number[], targets: [] as number[], powers: [] };

	/** Someone else has had the bed at `target` for `seconds`. */
	heatElsewhere(target: number, seconds: number): void {
		this.bedStore.temperatures = Array(seconds + 1).fill(target);
		this.bedStore.targets = Array(seconds + 1).fill(target);
		this.update({ heater_bed: { target, temperature: target } });
	}

	/** The meshes go without a word to the app, as between two status updates. */
	forgetBedMesh(): void {
		this.status.bed_mesh = { ...this.status.bed_mesh, profiles: {}, probed_matrix: [[]] };
	}

	shutdown(message: string): void {
		this.status.webhooks = { state: 'shutdown', state_message: message };
		this.status.heater_bed.target = 0;
		this.notify('notify_klippy_shutdown');
	}

	/** Klipper leaves and comes back with heaters off, nothing homed and nothing levelled. */
	private restart(): void {
		this.notify('notify_klippy_disconnected');
		// Moonraker drops subscriptions when Klipper goes away.
		this.subscriptions.clear();
		this.status.heater_bed.target = 0;
		this.status.toolhead.homed_axes = '';
		for (const name of ['quad_gantry_level', 'z_tilt'])
			if (this.status[name]) this.status[name] = { applied: false };
		this.status.webhooks = this.restartFailure
			? { state: 'error', state_message: this.restartFailure }
			: { state: 'ready', state_message: 'Printer is ready' };
		// Moonraker announces only a Klipper that comes back ready.
		if (!this.restartFailure)
			setTimeout(() => this.notify('notify_klippy_ready'), RESTART_PAUSE_MS);
	}

	private run(script: string): void {
		if (script === 'G28') this.update({ toolhead: { homed_axes: 'xyz' } });
		if (script === 'QUAD_GANTRY_LEVEL') this.update({ quad_gantry_level: { applied: true } });
		const bed = script.match(/^M(?:140|190) S(\d+)/);
		if (bed) {
			const target = Number(bed[1]);
			this.update({ heater_bed: { target, ...(target && { temperature: target }) } });
		}
		if (script === 'BED_MESH_CALIBRATE') this.mesh = CALIBRATED;
		if (!script.includes('PROBE')) return;
		const [, x, y] = script.match(/X([\d.]+) Y([\d.]+)/)!;
		const z = this.surface(Number(x), Number(y));
		this.notify('notify_gcode_response', `// probe at ${x},${y} is z=${z.toFixed(6)}`);
	}
}
