import { describe, expect, it } from 'vitest';
import { probeKlipperMesh } from './import-klipper-mesh.ts';
import {
	bedOff,
	emergencyStop,
	endTapingSession,
	homeAll,
	keepMotorsOn,
	moveToEdgeCheck,
	parkForTaping,
	restartFirmware
} from './machine-actions.ts';
import { measureGrid } from './measure-grid.ts';
import type { PrinterStatus } from './ports/printer-port.ts';
import { preparation, type CommandControl } from './prepare.ts';
import { updateSettings } from './session-files.ts';
import { createHarness } from './testing/harness.ts';

const QUAD = { command: 'QUAD_GANTRY_LEVEL', applied: false } as const;
const MESH = {
	profile_name: 'default',
	mesh_min: [10, 10],
	mesh_max: [200, 200],
	probed_matrix: [
		[0, 0.1, 0],
		[0, 0.2, 0],
		[0, 0.1, 0]
	]
};

/** A printer in the given state, heating to 60 °C with a 30 s soak unless told otherwise. */
function setup(change: PrinterStatus = {}, temperature = 60) {
	const harness = createHarness();
	harness.printer.update(change);
	updateSettings(harness.context, { measureTemperature: temperature, soakSeconds: 30 });
	const progress: string[] = [];
	const control = (more: CommandControl = {}): CommandControl => ({
		confirmed: preparation(harness.context),
		onProgress: (message) => progress.push(message),
		...more
	});
	/** What was sent, without the probing itself. */
	const commands = () => harness.printer.sentScripts.filter((script) => !script.includes('PROBE'));
	const probes = () => harness.printer.sentScripts.length - commands().length;
	return { ...harness, progress, control, commands, probes };
}

const SOAK = ['M190 S60', 'G4 P10000', 'G4 P10000', 'G4 P10000'];

describe('preparing a measurement', () => {
	it('sends only the probing when nothing is needed', async () => {
		const { context, control, commands, probes } = setup({}, 0);
		await measureGrid(context, control());
		expect(commands()).toEqual(['G1 Z10 F900']);
		expect(probes()).toBe(144);
	});

	it('only homes when only homing is needed', async () => {
		const { context, control, commands } = setup({ homedAxes: '' }, 0);
		await measureGrid(context, control());
		expect(commands()).toEqual(['G28', 'G1 Z10 F900']);
	});

	it('restarts, heats, homes, levels and homes Z again, in that order', async () => {
		const { context, printer, control, commands, progress } = setup({
			klippyState: 'shutdown',
			gantry: { ...QUAD, applied: true }
		});
		await measureGrid(context, control());
		expect(printer.restarts).toBe(1);
		expect(commands()).toEqual([...SOAK, 'G28', 'QUAD_GANTRY_LEVEL', 'G28 Z', 'G1 Z10 F900']);
		expect(progress.slice(0, 3)).toEqual([
			'Restarting firmware…',
			'Heating bed to 60 °C',
			'Soaking… 30 s left'
		]);
		expect(progress).toEqual(
			expect.arrayContaining(['Homing…', 'Levelling the gantry…', 'Grid: starting'])
		);
	});

	it.each([
		['no levelling section', null],
		['already levelled', { command: 'Z_TILT_ADJUST', applied: true }]
	] as const)('does not level with %s', async (_, gantry) => {
		const { context, control, commands } = setup({ gantry }, 0);
		await measureGrid(context, control());
		expect(commands()).toEqual(['G1 Z10 F900']);
	});

	it('refuses to restart, home or level without a confirmation', async () => {
		const { context, printer } = setup({ klippyState: 'error', homedAxes: '' });
		await expect(measureGrid(context)).rejects.toThrow('now also needs to restart the firmware');
		expect(printer.restarts).toBe(0);
		expect(printer.sentScripts).toEqual([]);
	});

	it('does nothing the user was not told about when the state changed meanwhile', async () => {
		const { context, printer, control } = setup({}, 0);
		const confirmed = control();
		printer.update({ klippyState: 'shutdown' });
		await expect(measureGrid(context, confirmed)).rejects.toThrow(
			'also needs to restart the firmware and home all axes'
		);
		expect(printer.restarts).toBe(0);
		expect(printer.sentScripts).toEqual([]);
	});

	it('soaks only when told so: a bed that cooled after the confirmation stops the command', async () => {
		const { context, printer, control } = setup();
		await measureGrid(context, control());
		const confirmed = control();
		printer.update({ bedTemperature: 30 });
		printer.sentScripts.length = 0;
		await expect(measureGrid(context, confirmed)).rejects.toThrow('soak the bed');
		expect(printer.sentScripts).toEqual([]);
	});

	it('owns up to the restart when more turns out to be needed after it', async () => {
		const { context, printer, control } = setup({ klippyState: 'shutdown', gantry: null }, 0);
		printer.restarting = () => printer.update({ gantry: QUAD });
		await expect(measureGrid(context, control())).rejects.toThrow(
			/^The firmware was restarted.*level the gantry.*press the button again/
		);
		expect(printer.sentScripts).toEqual([]);
	});

	it.each(['printing', 'paused'])('does nothing while a print is %s', async (printState) => {
		const { context, printer, control } = setup({ klippyState: 'shutdown', printState });
		await expect(measureGrid(context, control())).rejects.toThrow('A print is active');
		await expect(restartFirmware(context)).rejects.toThrow('A print is active');
		expect(printer.restarts).toBe(0);
		expect(printer.sentScripts).toEqual([]);
	});

	it('restarts a stopped Klipper that has no print state, but sends nothing if it stays unknown', async () => {
		const { context, printer, control } = setup({ klippyState: 'error', printState: null });
		await expect(measureGrid(context, control())).rejects.toThrow('whether it is printing');
		expect(printer.restarts).toBe(1);
		expect(printer.sentScripts.filter((script) => script !== 'M140 S0')).toEqual([]);
	});

	it.each(['MCU unable to connect', 'Klipper was not ready again after 150 s'])(
		'stops after one restart that fails: %s',
		async (message) => {
			const { context, printer, control, progress } = setup({ klippyState: 'error' });
			printer.restarting = () => {
				throw new Error(message);
			};
			await expect(measureGrid(context, control())).rejects.toThrow(
				`Restarting the firmware failed: ${message}`
			);
			expect(printer.restarts).toBe(1);
			expect(printer.sentScripts).toEqual([]);
			expect(progress.at(-1)).toBe('');
		}
	);

	it('says which step failed and switches the bed off', async () => {
		const { context, printer, control, commands } = setup({ homedAxes: '' });
		printer.respond = (script) => {
			if (script === 'G28') throw new Error('No trigger on z after full movement');
			return [];
		};
		await expect(measureGrid(context, control())).rejects.toThrow(
			'Homing failed: No trigger on z after full movement'
		);
		expect(commands()).toEqual([...SOAK, 'G28', 'M140 S0']);
	});

	it('reports a failed bed-off without hiding why the command failed', async () => {
		const { context, printer, control, log } = setup({ homedAxes: '' });
		printer.respond = (script) => {
			if (script === 'G28') throw new Error('No trigger on z');
			if (script === 'M140 S0') throw new Error('MCU busy');
			return [];
		};
		await expect(measureGrid(context, control())).rejects.toThrow('Homing failed: No trigger on z');
		expect(log).toContain('ERROR: M140 S0 failed: MCU busy');
	});

	/** How long a slow but healthy printer takes, past the 2 minutes a script gets by default. */
	const slow = (script: string) => {
		if (script.startsWith('M190')) return 15 * 60_000;
		if (script.startsWith('G28')) return 3 * 60_000;
		if (script === 'QUAD_GANTRY_LEVEL') return 6 * 60_000;
		// A dwell is answered only when it is over, and whatever was queued before it.
		return script.startsWith('G4 P') ? Number(script.slice(4)) + 5_000 : 0;
	};

	it('waits out slow heating, soaking, homing and levelling', async () => {
		const { context, printer, control } = setup({ homedAxes: '', gantry: QUAD });
		printer.duration = slow;
		await measureGrid(context, control());
		expect(context.store.state.measurements).toHaveLength(1);
	});

	it.each([
		['Home all', homeAll],
		['Park', parkForTaping]
	])('waits out slow homing for %s', async (_, command) => {
		const { context, printer, control } = setup({ homedAxes: '' });
		printer.duration = slow;
		await expect(command(context, control())).resolves.toBeUndefined();
	});

	it.each([
		['Park', parkForTaping],
		['the edge check', moveToEdgeCheck]
	])('refuses %s without a connection or while busy', async (_, command) => {
		const { context, printer, control } = setup({}, 0);
		printer.disconnect();
		await expect(command(context, control())).rejects.toThrow('Not connected');
		await printer.connect();
		await context.activity.run(() => expect(command(context, control())).rejects.toThrow('Busy'));
		expect(printer.sentScripts).toEqual([]);
	});

	it('parks without lowering a head that is already higher', async () => {
		const { context, printer } = setup({ position: [0, 0, 100] });
		await parkForTaping(context);
		expect(printer.sentScripts).toEqual(['G90\nG1 Z100 F900\nG1 X117.5 Y223 F6000']);
	});

	const STEPS = [
		'Restarting firmware',
		'Heating bed',
		'Soaking',
		'Homing…',
		'Levelling',
		'Homing Z',
		'Grid: 1/'
	];

	it.each(STEPS)('ends the sequence when stopped at "%s"', async (step) => {
		const { context, printer, control } = setup({ klippyState: 'shutdown', gantry: QUAD });
		const stop = new AbortController();
		let sent = 0;
		const onProgress = (message: string) => {
			if (!message.startsWith(step)) return;
			sent = printer.sentScripts.length;
			stop.abort();
		};
		await expect(
			measureGrid(context, control({ signal: stop.signal, onProgress }))
		).rejects.toThrow('Stopped by user');
		expect(printer.currentStatus.bedTarget).toBe(0);
		const after = printer.sentScripts.slice(sent);
		expect(after.filter((script) => /G28|LEVEL|PROBE|M190|G4/.test(script))).toEqual([]);
		expect(context.store.state.measurements).toEqual([]);
	});

	it.each(STEPS)('ends the sequence on an emergency stop at "%s"', async (step) => {
		const { context, printer, control } = setup({ klippyState: 'shutdown', gantry: QUAD });
		let sent: number | undefined;
		const onProgress = (message: string) => {
			if (sent !== undefined || !message.startsWith(step)) return;
			sent = printer.sentScripts.length;
			void emergencyStop(context);
		};
		await expect(measureGrid(context, control({ onProgress }))).rejects.toThrow(
			'Stopped by EMERGENCY STOP'
		);
		expect(printer.currentStatus.bedTarget).toBe(0);
		const after = printer.sentScripts.slice(sent);
		expect(after.filter((script) => /G28|LEVEL|PROBE|M190|G4/.test(script))).toEqual([]);
		expect(printer.restarts).toBe(step === 'Restarting firmware' ? 0 : 1);
	});

	it.each(['stop', 'emergency stop'])(
		'goes no further after a %s while the restart is running',
		async (how) => {
			const { context, printer, control } = setup({ klippyState: 'shutdown' });
			const stop = new AbortController();
			printer.restarting = () => (how === 'stop' ? stop.abort() : void emergencyStop(context));
			await expect(measureGrid(context, control({ signal: stop.signal }))).rejects.toThrow(
				/Stopped by/
			);
			expect(printer.restarts).toBe(1);
			expect(printer.sentScripts).toEqual([]);
		}
	);

	it('sends no move after an emergency stop, even before Klipper says it stopped', async () => {
		const { context, printer, control } = setup();
		let sent: number | undefined;
		const onProgress = (message: string) => {
			if (sent !== undefined || !message.startsWith('Grid: 1/')) return;
			sent = printer.sentScripts.length;
			void emergencyStop(context);
		};
		await expect(measureGrid(context, control({ onProgress }))).rejects.toThrow('EMERGENCY STOP');
		expect(printer.sentScripts.slice(sent)).toEqual(['M140 S0']);
	});

	it.each([
		['QUAD_GANTRY_LEVEL', 'QUAD_GANTRY_LEVEL'],
		['Z_TILT_ADJUST', 'Z_TILT_ADJUST']
	] as const)('levels with %s and homes Z again', async (command, sent) => {
		const { context, control, commands } = setup({ gantry: { command, applied: false } }, 0);
		await measureGrid(context, control());
		expect(commands()).toEqual([sent, 'G28 Z', 'G1 Z10 F900']);
	});

	it('stops when Klipper shuts down while heating, which `M190` does not report', async () => {
		const { context, printer, control } = setup({ homedAxes: '' });
		printer.respond = () => {
			printer.update({ klippyState: 'shutdown', klippyMessage: 'ADC out of range' });
			return [];
		};
		await expect(measureGrid(context, control())).rejects.toThrow(
			'Heating the bed failed: ADC out of range'
		);
		expect(printer.sentScripts).toEqual(['M190 S60']);
	});

	it('sends nothing more, and leaves the heater alone, once a print starts', async () => {
		const { context, printer, control } = setup({ homedAxes: '' });
		const onProgress = (message: string) => {
			if (message.startsWith('Soaking')) printer.update({ printState: 'printing' });
		};
		await expect(measureGrid(context, control({ onProgress }))).rejects.toThrow('print is active');
		expect(printer.sentScripts).toEqual(['M190 S60']);
	});

	it('takes in what changed while the confirmation was open before sending', async () => {
		const { context, printer, control } = setup({ homedAxes: '' });
		const confirmed = control();
		// A browser delivers what arrived during `confirm()` only once it is let to.
		const query = printer.queryObjects.bind(printer);
		printer.queryObjects = async (objects) => {
			printer.update({ klippyState: 'shutdown' });
			return query(objects);
		};
		await expect(measureGrid(context, confirmed)).rejects.toThrow('restart the firmware');
		expect(printer.sentScripts).toEqual([]);
		expect(printer.restarts).toBe(0);
	});

	it('does not move after homing for Park is stopped', async () => {
		const { context, printer, control } = setup({ homedAxes: '' });
		const stop = new AbortController();
		const onProgress = (message: string) => void (message === 'Homing…' && stop.abort());
		await expect(
			parkForTaping(context, control({ signal: stop.signal, onProgress }))
		).rejects.toThrow('Stopped by user');
		expect(printer.sentScripts.filter((script) => script.includes('G1'))).toEqual([]);
	});

	it.each([
		['Home all', homeAll],
		['Park', parkForTaping],
		['End session', endTapingSession],
		['Bed off', bedOff],
		['Keep motors on', keepMotorsOn]
	])('sends nothing for %s during a print or when that is unknown', async (_, command) => {
		const { context, printer } = setup({ printState: 'printing' });
		await expect(command(context)).rejects.toThrow('A print is active');
		printer.update({ printState: null });
		await expect(command(context)).rejects.toThrow('whether it is printing');
		expect(printer.sentScripts).toEqual([]);
	});

	it.each([
		['a prepared grid', measureGrid],
		['Klipper’s own mesh', probeKlipperMesh]
	])('is followed by a plan without being asked: %s', async (_, measure) => {
		const { context, printer, control } = setup({ bedMesh: {}, homedAxes: '' });
		printer.objects = { bed_mesh: MESH };
		await measure(context, control());
		await context.planning.settled();
		expect(context.store.state.planSummary).toBeTruthy();
		expect(context.store.state.planned.length).toBeGreaterThan(0);
	});

	it('homes before parking, only when confirmed', async () => {
		const { context, printer, control } = setup({ homedAxes: '' });
		await expect(parkForTaping(context)).rejects.toThrow('no longer homed');
		expect(printer.sentScripts).toEqual([]);
		await parkForTaping(context, control());
		expect(printer.sentScripts).toEqual(['G28', 'G90\nG1 Z60 F900\nG1 X117.5 Y223 F6000']);
	});
});

describe('the soak', () => {
	async function soaked() {
		const harness = setup();
		await measureGrid(harness.context, harness.control());
		harness.printer.sentScripts.length = 0;
		harness.progress.length = 0;
		return harness;
	}

	it('leaves the bed on after success and is skipped by the next measurement', async () => {
		const { context, printer, control, commands, progress } = await soaked();
		expect(printer.currentStatus.bedTarget).toBe(60);
		await measureGrid(context, control());
		expect(commands()).toEqual(['G1 Z10 F900']);
		expect(progress[0]).toBe('Grid: starting · bed has been at 60 °C for 30 s, no soak needed');
	});

	it('is still good after a small dip and a shorter soak', async () => {
		const { context, printer } = await soaked();
		printer.update({ bedTemperature: 57 });
		updateSettings(context, { soakSeconds: 10 });
		expect(preparation(context).heat).toBe('soaked');
	});

	type Harness = Awaited<ReturnType<typeof soaked>>;
	const reasons: [string, (harness: Harness) => void][] = [
		['another target', ({ printer }) => printer.update({ bedTarget: 70 })],
		['the heater off', ({ printer }) => printer.update({ bedTarget: 0 })],
		[
			'a cooled bed, even once warm again',
			({ printer }) => {
				printer.update({ bedTemperature: 56.9 });
				printer.update({ bedTemperature: 60 });
			}
		],
		[
			'a Klipper shutdown',
			({ printer }) => {
				printer.update({ klippyState: 'shutdown' });
				printer.update({ klippyState: 'ready' });
			}
		],
		[
			'a lost connection',
			({ printer }) => {
				printer.disconnect();
				void printer.connect();
			}
		],
		['a longer soak', ({ context }) => updateSettings(context, { soakSeconds: 31 })],
		[
			'another temperature set',
			({ context }) => updateSettings(context, { measureTemperature: 65 })
		]
	];

	it.each(reasons)('is done in full after %s', async (_, change) => {
		const harness = await soaked();
		change(harness);
		expect(preparation(harness.context).heat).toBe('soak');
	});

	it('is done in full when the bed cooled during the soak', async () => {
		const { context, printer, control } = setup();
		const onProgress = (message: string) => {
			if (message === 'Soaking… 20 s left') printer.update({ bedTemperature: 50 });
			if (message === 'Soaking… 10 s left') printer.update({ bedTemperature: 60 });
		};
		await measureGrid(context, control({ onProgress }));
		expect(preparation(context).heat).toBe('soak');
	});

	it('records the temperature the bed is set to when heating is off', async () => {
		const { context, control } = await soaked();
		updateSettings(context, { measureTemperature: 0 });
		await measureGrid(context, control());
		expect(context.store.state.measurements.at(-1)?.bedTemperature).toBe(60);
	});

	it('does not count while it is still running', async () => {
		const { context, control } = setup();
		let during: string | undefined;
		const onProgress = (message: string) => {
			if (message.startsWith('Soaking')) during ??= preparation(context).heat;
		};
		await measureGrid(context, control({ onProgress }));
		expect(during).toBe('soak');
	});

	it('does not count if the bed was never reported hot while soaking', async () => {
		const { context, printer, control } = setup({ homedAxes: '' });
		const send = printer.sendGcode.bind(printer);
		printer.sendGcode = async (script) => {
			await send(script);
			if (script.startsWith('M190')) printer.update({ bedTemperature: 20 });
		};
		const onProgress = (message: string) => {
			if (message === 'Homing…') printer.update({ bedTemperature: 60 });
		};
		await measureGrid(context, control({ onProgress }));
		expect(preparation(context).heat).toBe('soak');
	});

	it('is unknown to a freshly loaded page', () => {
		const { context } = setup({ bedTarget: 60, bedTemperature: 60 });
		expect(preparation(context).heat).toBe('soak');
	});

	it.each(['G4', 'PROBE'])('does not count after a failure in %s', async (command) => {
		const { context, printer, control } = setup();
		const respond = printer.respond;
		printer.respond = (script) => {
			if (script.includes(command)) throw new Error('boom');
			return respond(script);
		};
		await expect(measureGrid(context, control())).rejects.toThrow('boom');
		expect(printer.sentScripts.at(-1)).toBe('M140 S0');
		expect(preparation(context).heat).toBe('soak');
	});
});

describe('probeKlipperMesh', () => {
	it('prepares, calibrates, records the real temperature and saves nothing', async () => {
		const { context, printer, control, commands } = setup({ bedMesh: {}, homedAxes: '' });
		printer.objects = { bed_mesh: MESH };
		await probeKlipperMesh(context, control());
		expect(commands()).toEqual([...SOAK, 'G28', 'BED_MESH_CALIBRATE', 'G90\nG1 Z10 F900']);
		expect(context.store.state.measurements[0]).toMatchObject({
			bedTemperature: 60,
			source: 'mesh default'
		});
		expect(preparation(context).heat).toBe('soaked');
	});

	it('records a mesh just probed even if it equals the last one', async () => {
		const { context, printer, control } = setup({ bedMesh: {} });
		printer.objects = { bed_mesh: MESH };
		await probeKlipperMesh(context, control());
		await probeKlipperMesh(context, control());
		expect(context.store.state.measurements).toHaveLength(2);
	});

	it('needs a [bed_mesh] section', async () => {
		const { context, printer, control } = setup();
		await expect(probeKlipperMesh(context, control())).rejects.toThrow('[bed_mesh]');
		expect(printer.sentScripts).toEqual([]);
	});
});

/** `seconds` of Moonraker's temperature store, one sample a second. */
const samples = (seconds: number, temperature = 60, target = 60) =>
	Array.from({ length: seconds + 1 }, () => ({ temperature, target }));

describe('a bed someone else heated', () => {
	/** The app connects to a bed that is at 60 °C, with that temperature history. */
	async function connectTo(history: ReturnType<typeof samples>) {
		const harness = setup();
		harness.printer.disconnect();
		harness.printer.history = history;
		harness.printer.update({ bedTarget: 60, bedTemperature: 60 });
		await harness.printer.connect();
		await harness.context.soak.settled();
		return harness;
	}

	it('is not soaked again when it has been hot long enough', async () => {
		const { context, control, commands, progress } = await connectTo(samples(720));
		await measureGrid(context, control());
		expect(commands()).toEqual(['G1 Z10 F900']);
		expect(progress[0]).toContain('bed has been at 60 °C for 12 min, no soak needed');
	});

	// The soak is 30 s here.
	it('is soaked only for the rest of the time', async () => {
		const { context, control, commands, progress } = await connectTo(samples(10));
		expect(preparation(context)).toMatchObject({ heat: 'soak', held: 10 });
		await measureGrid(context, control());
		expect(commands().slice(0, 3)).toEqual(['M190 S60', 'G4 P10000', 'G4 P10000']);
		expect(commands().filter((script) => script.startsWith('G4'))).toHaveLength(2);
		expect(progress).toContain('Soaking… 20 s left');
	});

	it.each([
		['a dip below the margin', [...samples(720), ...samples(0, 56.9), ...samples(5)]],
		['another target', [...samples(720, 70, 70), ...samples(5)]],
		['a heater that was off', [...samples(720, 60, 0), ...samples(5)]],
		['a sample without a reading', [...samples(720), ...samples(0, NaN), ...samples(5)]]
	])('counts only the time since %s', async (_, history) => {
		const { context } = await connectTo(history);
		expect(preparation(context).held).toBe(5);
	});

	it('keeps the margin Klipper’s control needs: 3 °C', async () => {
		const { context } = await connectTo([...samples(720, 57), ...samples(5)]);
		expect(preparation(context).held).toBe(726);
	});

	it.each([
		['no history', () => []],
		[
			'a history that cannot be read',
			() => {
				throw new Error('Method not found');
			}
		]
	])('is soaked in full with %s', async (_, read) => {
		const harness = setup();
		harness.printer.disconnect();
		harness.printer.bedHistory = async () => read();
		harness.printer.update({ bedTarget: 60, bedTemperature: 60 });
		await harness.printer.connect();
		await harness.context.soak.settled();
		expect(preparation(harness.context)).toMatchObject({ heat: 'soak', held: 0 });
		harness.clock.advance(30_000);
		expect(preparation(harness.context).heat).toBe('soaked');
	});

	it('forgets it at a Klipper restart, whatever the history said before', async () => {
		const { context, printer } = await connectTo(samples(720));
		printer.update({ klippyState: 'disconnected' });
		printer.update({ klippyState: 'ready' });
		expect(preparation(context)).toMatchObject({ heat: 'soak', held: 0 });
	});

	it('takes only what the history shows after a lost connection', async () => {
		const { context, printer } = await connectTo(samples(720));
		printer.disconnect();
		printer.history = [...samples(720, 20, 0), ...samples(8)];
		await printer.connect();
		await context.soak.settled();
		expect(preparation(context).held).toBe(8);
	});

	it('says what it skipped even when the history arrived after the question', async () => {
		const harness = setup();
		const { context, printer, control, progress, commands } = harness;
		let answer = () => {};
		printer.disconnect();
		printer.bedHistory = () => new Promise((resolve) => (answer = () => resolve(samples(720))));
		printer.update({ bedTarget: 60, bedTemperature: 60 });
		await printer.connect();
		const running = measureGrid(context, control());
		answer();
		await running;
		expect(commands()).toEqual(['G1 Z10 F900']);
		expect(progress.join()).toContain('bed has been at 60 °C for 12 min, no soak needed');
	});

	it('does not credit a late history to a bed that cooled and was heated again', async () => {
		const { context, printer } = setup();
		let answer = () => {};
		printer.disconnect();
		printer.bedHistory = () => new Promise((resolve) => (answer = () => resolve(samples(720))));
		printer.update({ bedTarget: 60, bedTemperature: 60 });
		await printer.connect();
		printer.update({ bedTemperature: 30 });
		printer.update({ bedTemperature: 60 });
		answer();
		await context.soak.settled();
		expect(preparation(context)).toMatchObject({ heat: 'soak', held: 0 });
	});

	it('soaks no more than was confirmed when the bed cooled since', async () => {
		const { context, printer, control } = await connectTo(samples(10));
		const confirmed = control();
		printer.update({ bedTemperature: 30 });
		await expect(measureGrid(context, confirmed)).rejects.toThrow('soak the bed');
		expect(printer.sentScripts).toEqual([]);
	});
});
