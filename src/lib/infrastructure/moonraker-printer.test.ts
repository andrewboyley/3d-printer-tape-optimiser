import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws';
import { MoonrakerPrinter, moonrakerUrl } from './moonraker-printer.ts';

type Reply = (params: Record<string, unknown>, socket: ServerSocket) => unknown;

const STATUS = {
	webhooks: { state: 'ready', state_message: 'Printer is ready' },
	toolhead: { homed_axes: 'xyz', position: [1, 2, 3, 0] },
	heater_bed: { temperature: 20, target: 0 },
	print_stats: { state: 'standby' },
	idle_timeout: { state: 'Ready' }
};

let server: WebSocketServer;
let host: string;
let replies: Record<string, Reply>;
let calls: { method: string; params: Record<string, unknown> }[];
let log: string[];
let printer: MoonrakerPrinter;

const notify = (socket: ServerSocket, method: string, ...params: unknown[]) =>
	socket.send(JSON.stringify({ jsonrpc: '2.0', method, params }));

const NEVER = Symbol('no reply');

beforeEach(async () => {
	calls = [];
	log = [];
	replies = {
		'server.info': () => ({ klippy_state: 'ready' }),
		'printer.objects.subscribe': () => ({ status: STATUS }),
		'printer.gcode.script': () => 'ok',
		'printer.emergency_stop': () => 'ok'
	};
	server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
	server.on('connection', (socket) =>
		socket.on('message', (data) => {
			const { id, method, params } = JSON.parse(String(data));
			calls.push({ method, params });
			const result = replies[method]?.(params, socket);
			if (result === NEVER) return;
			const body =
				result instanceof Error ? { error: { message: result.message } } : { result: result ?? {} };
			socket.send(JSON.stringify({ jsonrpc: '2.0', id, ...body }));
		})
	);
	await new Promise((resolve) => server.on('listening', resolve));
	host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
	printer = new MoonrakerPrinter(
		{ notify: (line) => log.push(line) },
		{ requestMs: 2000, reconnectDelaysMs: [10] }
	);
});

afterEach(async () => {
	printer.disconnect();
	for (const client of server.clients) client.terminate();
	await new Promise((resolve) => server.close(resolve));
});

describe('moonrakerUrl', () => {
	it('adds the websocket scheme and path, keeping an explicit scheme', () => {
		expect(moonrakerUrl('printer.local')).toBe('ws://printer.local/websocket');
		expect(moonrakerUrl('wss://printer.local/')).toBe('wss://printer.local/websocket');
		expect(moonrakerUrl('https://printer.local')).toBe('wss://printer.local/websocket');
	});
});

describe('MoonrakerPrinter', () => {
	it('is connected with a populated status once the subscription has answered', async () => {
		await printer.connect(host);
		expect(printer.connectionState).toBe('connected');
		expect(printer.status()).toMatchObject({ klippyState: 'ready', homedAxes: 'xyz' });
		expect(calls.map((call) => call.method)).toEqual(['server.info', 'printer.objects.subscribe']);
	});

	it('merges partial status updates and tells listeners', async () => {
		await printer.connect(host);
		const changed = vi.fn();
		printer.onStatusChange(changed);
		for (const socket of server.clients)
			notify(socket, 'notify_status_update', { heater_bed: { temperature: 55 } });
		await vi.waitFor(() => expect(printer.status().bedTemperature).toBe(55));
		expect(printer.status().bedTarget).toBe(0);
		expect(changed).toHaveBeenCalled();
	});

	it('delivers output before sendGcode resolves and does not log temperature reports', async () => {
		replies['printer.gcode.script'] = (_params, socket) => {
			notify(socket, 'notify_gcode_response', 'ok B:20 /0 T0:21 /0');
			notify(socket, 'notify_gcode_response', '// probe at 1,1 is z=0.5');
			return 'ok';
		};
		await printer.connect(host);
		const lines: string[] = [];
		printer.onGcodeOutput((line) => lines.push(line));
		await printer.sendGcode('PROBE');
		expect(lines).toEqual(['ok B:20 /0 T0:21 /0', '// probe at 1,1 is z=0.5']);
		expect(log).toEqual(['// probe at 1,1 is z=0.5']);
	});

	it('reports Klipper errors and honours the per-call timeout', async () => {
		await printer.connect(host);
		replies['printer.gcode.script'] = () => new Error('Must home axis first');
		await expect(printer.sendGcode('G1 X1')).rejects.toThrow('Must home axis first');
		replies['printer.gcode.script'] = () => NEVER;
		await expect(printer.sendGcode('G4', { timeoutMs: 20 })).rejects.toThrow('timed out');
	});

	it('queries objects and sends the emergency stop', async () => {
		replies['printer.objects.query'] = () => ({ status: { bed_mesh: { profile_name: 'a' } } });
		await printer.connect(host);
		await expect(printer.queryObjects({ bed_mesh: ['profile_name'] })).resolves.toEqual({
			bed_mesh: { profile_name: 'a' }
		});
		await printer.emergencyStop();
		expect(calls.at(-1)?.method).toBe('printer.emergency_stop');
	});

	it('rejects pending requests on a drop and reconnects', async () => {
		await printer.connect(host);
		replies['printer.gcode.script'] = (_params, socket) => {
			socket.terminate();
			return NEVER;
		};
		await expect(printer.sendGcode('G28')).rejects.toThrow('disconnected');
		expect(printer.status()).toEqual({});
		await vi.waitFor(() => expect(printer.connectionState).toBe('connected'));
		expect(log).toContain('disconnected');
		expect(log).toContain(`reconnected to ${host}`);
	});

	it('does not reconnect after disconnect', async () => {
		await printer.connect(host);
		printer.disconnect();
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(printer.connectionState).toBe('disconnected');
		expect(calls).toHaveLength(2);
		await expect(printer.sendGcode('G28')).rejects.toThrow('not connected');
	});

	it('abandons an attempt at once when disconnected while opening', async () => {
		const attempt = printer.connect(host);
		printer.disconnect();
		await expect(attempt).rejects.toThrow('disconnected');
		expect(log).toEqual([]);
	});

	it('fails a connection that is refused', async () => {
		await expect(printer.connect('127.0.0.1:1')).rejects.toThrow();
		expect(printer.connectionState).toBe('disconnected');
		expect(log[0]).toMatch(/^websocket error/);
	});

	it('stays connected while Klipper is down and subscribes when it is ready', async () => {
		replies['server.info'] = () => ({ klippy_state: 'shutdown' });
		replies['printer.objects.subscribe'] = () => new Error('Klippy Disconnected');
		await printer.connect(host);
		expect(printer.status()).toEqual({ klippyState: 'shutdown' });
		replies['printer.objects.subscribe'] = () => ({ status: STATUS });
		for (const socket of server.clients) notify(socket, 'notify_klippy_ready');
		await vi.waitFor(() => expect(printer.status().klippyState).toBe('ready'));
		for (const socket of server.clients) notify(socket, 'notify_klippy_shutdown');
		await vi.waitFor(() => expect(printer.status().klippyState).toBe('shutdown'));
	});
});

describe('firmware restart', () => {
	let klippy: { state: string; state_message: string };
	const announce = (method: string) => {
		for (const socket of server.clients) notify(socket, method);
	};

	beforeEach(async () => {
		klippy = { state: 'shutdown', state_message: 'Shutdown due to M112 command' };
		replies['server.info'] = () => ({ klippy_state: klippy.state });
		replies['printer.info'] = () => klippy;
		replies['printer.firmware_restart'] = () => 'ok';
		printer = new MoonrakerPrinter(
			{ notify: (line) => log.push(line) },
			{ requestMs: 2000, pollMs: 10, restartMs: 500 }
		);
		await printer.connect(host);
	});

	/** Klipper goes away after the reply, then comes back as `after`. */
	const comesBack = (after: typeof klippy, ...notifications: string[]) => {
		replies['printer.firmware_restart'] = () => {
			setTimeout(() => {
				klippy = after;
				announce('notify_klippy_disconnected');
				setTimeout(() => notifications.forEach(announce), 20);
			}, 30);
			return 'ok';
		};
	};

	it('waits until Klipper has gone and is ready again, then has a fresh status', async () => {
		comesBack({ state: 'ready', state_message: 'Printer is ready' }, 'notify_klippy_ready');
		await printer.restartFirmware();
		expect(printer.status()).toMatchObject({ klippyState: 'ready', homedAxes: 'xyz' });
		expect(log).toContain('notify_klippy_disconnected');
		await vi.waitFor(() => expect(log).toContain('notify_klippy_ready'));
	});

	it('gives Klipper’s message when it comes back in error, which is not announced', async () => {
		comesBack({ state: 'error', state_message: "mcu 'mcu': Unable to connect" });
		await expect(printer.restartFirmware()).rejects.toThrow('Unable to connect');
		expect(printer.status().klippyMessage).toContain('Unable to connect');
		expect(calls.filter((call) => call.method === 'printer.firmware_restart')).toHaveLength(1);
	});

	it('gives up after the timeout', async () => {
		comesBack({ state: 'startup', state_message: '' });
		await expect(printer.restartFirmware()).rejects.toThrow('not ready again');
	});

	it('stops waiting when told to', async () => {
		const stop = new AbortController();
		const waiting = printer.restartFirmware(stop.signal);
		stop.abort();
		await expect(waiting).rejects.toThrow('abort');
	});
});

describe('what the printer has', () => {
	/** As Klipper answers: the fields of an object it has not loaded are `null`. */
	const reported = async (objects: Record<string, object>) => {
		replies['printer.objects.subscribe'] = () => ({ status: { ...STATUS, ...objects } });
		await printer.connect(host);
		return printer.status();
	};
	const none = {
		quad_gantry_level: { applied: null },
		z_tilt: { applied: null },
		bed_mesh: { profile_name: null }
	};

	it('has no levelling and no bed mesh without their config sections', async () => {
		const status = await reported(none);
		expect(status.gantry).toBeNull();
		expect(status.bedMesh).toBeUndefined();
	});

	it.each([
		['quad_gantry_level', 'QUAD_GANTRY_LEVEL'],
		['z_tilt', 'Z_TILT_ADJUST']
	])('levels a [%s] printer with %s', async (section, command) => {
		const status = await reported({ ...none, [section]: { applied: false } });
		expect(status.gantry).toEqual({ command, applied: false });
	});

	it('has a bed mesh once [bed_mesh] is configured, even with no mesh loaded', async () => {
		const status = await reported({ ...none, bed_mesh: { profile_name: '' } });
		expect(status.bedMesh).toBeDefined();
	});

	it('gives Klipper’s message when it is already shut down on connect', async () => {
		replies['server.info'] = () => ({ klippy_state: 'shutdown' });
		replies['printer.objects.subscribe'] = () => new Error('Klippy Disconnected');
		replies['printer.info'] = () => ({ state: 'shutdown', state_message: 'MCU shutdown' });
		await printer.connect(host);
		expect(printer.status()).toMatchObject({
			klippyState: 'shutdown',
			klippyMessage: 'MCU shutdown'
		});
	});
});

describe('the bed’s temperature history', () => {
	const history = async (store: unknown) => {
		replies['server.temperature_store'] = () => store;
		await printer.connect(host);
		return printer.bedHistory();
	};

	it('is read from Moonraker’s temperature store, without any G-code', async () => {
		// docs/external_api/server.md, "Request Cached Temperature Data"
		const samples = await history({
			heater_bed: { temperatures: [21.05, 59.9], targets: [0, 60], powers: [0, 1] }
		});
		expect(samples).toEqual([
			{ temperature: 21.05, target: 0 },
			{ temperature: 59.9, target: 60 }
		]);
		expect(calls.at(-1)).toEqual({
			method: 'server.temperature_store',
			params: { include_monitors: false }
		});
		expect(calls.some((call) => call.method === 'printer.gcode.script')).toBe(false);
	});

	it.each([
		['no bed sensor', { extruder: { temperatures: [1], targets: [0] } }],
		['no targets', { heater_bed: { temperatures: [60] } }],
		['lists of different lengths', { heater_bed: { temperatures: [60, 60], targets: [60] } }],
		['nonsense', { heater_bed: { temperatures: 'hot', targets: 'on' } }]
	])('is empty with %s', async (_, store) => {
		expect(await history(store)).toEqual([]);
	});

	it('marks a missing reading as none at all', async () => {
		const [sample] = await history({ heater_bed: { temperatures: [null], targets: [60] } });
		expect(sample.temperature).toBeNaN();
	});
});
