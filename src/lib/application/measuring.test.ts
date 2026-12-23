import { describe, expect, it } from 'vitest';
import { OutOfReachError } from '../domain/errors.ts';
import { measureLineAfter, measureLineBefore } from './calibrate-line.ts';
import { MeasurementError, NotReadyError } from './errors.ts';
import { importKlipperMesh } from './import-klipper-mesh.ts';
import { measureGrid, plannedGrid } from './measure-grid.ts';
import { placeStrip, unplaceStrip } from './pieces.ts';
import { probePoints } from './probe-points.ts';
import { updateSettings } from './session-files.ts';
import { createHarness } from './testing/harness.ts';

const FLAT_MESH = {
	profile_name: 't',
	mesh_min: [10, 10],
	mesh_max: [200, 200],
	probed_matrix: [
		[0, 0.1, 0],
		[0, 0.2, 0],
		[0, 0.1, 0]
	]
};

describe('guards', () => {
	it.each([
		[{ klippyState: 'startup', klippyMessage: 'warming' }, 'Klipper not ready: warming'],
		[{ printState: 'printing' }, 'A print is active'],
		[{ printState: 'paused' }, 'A print is active'],
		[{ homedAxes: 'xy' }, 'Not homed']
	])('refuses to probe with %o', async (change, message) => {
		const { context, printer } = createHarness();
		Object.assign(printer.currentStatus, change);
		await expect(measureGrid(context)).rejects.toThrow(message);
		expect(printer.sentScripts).toEqual([]);
	});

	it('refuses without a connection', async () => {
		const { context, printer } = createHarness();
		printer.disconnect();
		await expect(measureGrid(context)).rejects.toThrow('Not connected');
		await expect(importKlipperMesh(context, 60)).rejects.toThrow(NotReadyError);
	});

	it('allows only one command at a time and no edits meanwhile', async () => {
		const { context } = createHarness();
		const running = measureGrid(context);
		await expect(measureGrid(context)).rejects.toThrow('Busy');
		expect(() => placeStrip(context, 1)).toThrow(NotReadyError);
		expect(() => unplaceStrip(context, 1)).toThrow(NotReadyError);
		await running;
		expect(context.activity.isBusy).toBe(false);
	});

	it('plans only after a measurement', async () => {
		const { context } = createHarness();
		await context.planning.settled();
		expect(context.store.state.planSummary).toBeNull();
	});
});

describe('measureGrid', () => {
	it('probes every point, records the grid and plans', async () => {
		const { context, printer, clock } = createHarness();
		clock.advance(1234);
		const progress: string[] = [];
		await measureGrid(context, { onProgress: (message) => progress.push(message) });
		await context.planning.settled();
		const [measurement] = context.store.state.measurements;
		expect(measurement.heights).toHaveLength(144);
		expect(measurement.takenAt).toBe(1234);
		expect(context.store.state.planned.length).toBeGreaterThan(0);
		expect(printer.sentScripts.at(-1)).toBe('G1 Z10 F900');
		expect(progress.at(-2)).toContain('144/144');
		expect(progress.at(-1)).toBe('');
	});

	it('estimates the time left from the points probed so far', async () => {
		const { context, printer, clock } = createHarness();
		const probe = printer.respond;
		printer.respond = (script) => {
			if (script.includes('PROBE')) clock.advance(60_000);
			return probe(script);
		};
		const progress: string[] = [];
		const points = [
			[100, 100],
			[110, 100],
			[120, 100]
		] as const;
		await probePoints(context, points, 'x', { onProgress: (message) => progress.push(message) });
		expect(progress).toEqual([
			'x: starting',
			'x: 1/3, about 2 min left',
			'x: 2/3, about 1 min left',
			'x: 3/3, about 0 min left',
			''
		]);
	});

	it('counts heating time in the estimate, as the original does', async () => {
		const { context, printer, clock } = createHarness();
		updateSettings(context, { measureTemperature: 60 });
		const probe = printer.respond;
		printer.respond = (script) => {
			if (script.startsWith('M190')) clock.advance(3 * 60_000);
			if (script.includes('PROBE')) clock.advance(60_000);
			return probe(script);
		};
		const progress: string[] = [];
		const points = [
			[100, 100],
			[110, 100]
		] as const;
		await probePoints(context, points, 'x', { onProgress: (message) => progress.push(message) });
		expect(progress).toContain('x: 1/2, about 4 min left');
	});

	it('heats and soaks first and switches the bed off afterwards', async () => {
		const { context, printer } = createHarness();
		updateSettings(context, { measureTemperature: 60, soakSeconds: 2 });
		await measureGrid(context);
		await context.planning.settled();
		expect(printer.sentScripts.slice(0, 2)).toEqual(['M190 S60', 'G4 P2000']);
		expect(printer.sentScripts.at(-1)).toBe('M140 S0');
		expect(context.store.state.measurements[0].bedTemperature).toBe(60);
	});

	it('stops after the current point and records nothing', async () => {
		const { context, printer } = createHarness();
		const stop = new AbortController();
		const onProgress = (message: string) => message.includes('1/') && stop.abort();
		await expect(measureGrid(context, { signal: stop.signal, onProgress })).rejects.toThrow(
			'Stopped by user'
		);
		expect(printer.sentScripts).toHaveLength(2);
		expect(context.store.state.measurements).toEqual([]);
		expect(context.activity.isBusy).toBe(false);
	});

	it('understands the newer probe wording and fails without a result', async () => {
		const { context, printer } = createHarness();
		printer.respond = () => ['// estimate contact at z=-0.125'];
		await expect(probePoints(context, [[100, 100]], 'x')).resolves.toEqual([-0.125]);
		printer.respond = () => ['ok'];
		await expect(measureGrid(context)).rejects.toThrow(MeasurementError);
	});

	it('checks every point for reach before moving', async () => {
		const { context, printer } = createHarness();
		await expect(
			probePoints(
				context,
				[
					[100, 100],
					[999, 100]
				],
				'x'
			)
		).rejects.toThrow(OutOfReachError);
		expect(printer.sentScripts).toEqual([]);
	});
});

describe('importKlipperMesh', () => {
	const meshHarness = () => {
		const harness = createHarness();
		harness.printer.objects = { bed_mesh: FLAT_MESH };
		return harness;
	};

	it('records the mesh like a grid, without needing homing', async () => {
		const { context, printer } = meshHarness();
		printer.currentStatus.homedAxes = '';
		await importKlipperMesh(context, 60);
		await context.planning.settled();
		const [measurement] = context.store.state.measurements;
		expect(measurement).toMatchObject({ columns: 3, rows: 3, source: 'mesh t', x0: 10, x1: 200 });
		expect(measurement.points[4]).toEqual([105, 105]);
		expect(measurement.heights[4]).toBe(0.2);
		expect(printer.sentScripts).toEqual([]);
	});

	it('shares the temperature rule with the probed grid', async () => {
		const { context, log } = meshHarness();
		await importKlipperMesh(context, 0);
		await context.planning.settled();
		placeStrip(context, context.store.state.planned[0].id);
		await importKlipperMesh(context, 60);
		await context.planning.settled();
		expect(context.store.state.rounds).toEqual([]);
		expect(log.join()).toContain('Temperature differs');
		expect(context.store.state.placed[0].pending).toBe(false);
	});

	it('records the temperature entered, not the heater target now', async () => {
		const { context, printer } = meshHarness();
		printer.currentStatus.bedTarget = 100;
		await importKlipperMesh(context, 55);
		await context.planning.settled();
		expect(context.store.state.measurements[0].bedTemperature).toBe(55);
		await expect(importKlipperMesh(context, NaN)).rejects.toThrow('from 0 to 150');
		expect(context.store.state.measurements).toHaveLength(1);
	});

	it.each([
		[undefined, 'No bed mesh'],
		[{ ...FLAT_MESH, probed_matrix: [[]] }, 'No bed mesh'],
		[{ ...FLAT_MESH, probed_matrix: [[0, 0, 0]] }, 'too small'],
		[
			{
				...FLAT_MESH,
				probed_matrix: [
					[0, 0, 0],
					[0, 0],
					[0, 0, 0]
				]
			},
			'full grid'
		]
	])('rejects %o', async (mesh, message) => {
		const { context, printer } = createHarness();
		printer.objects = { bed_mesh: mesh };
		await expect(importKlipperMesh(context, 60)).rejects.toThrow(message);
		expect(context.store.state.measurements).toEqual([]);
	});
});

describe('unplaceStrip', () => {
	it('puts a strip marked by mistake back where it was in the plan', async () => {
		const { context } = createHarness();
		await measureGrid(context);
		await context.planning.settled();
		const before = context.store.state.planned;
		placeStrip(context, before[0].id);
		unplaceStrip(context, before[0].id);
		expect(context.store.state.planned).toEqual(before);
		expect(context.store.state.placed).toEqual([]);
	});

	it('leaves a measured strip alone', async () => {
		const { context } = createHarness();
		await measureGrid(context);
		await context.planning.settled();
		const { id } = context.store.state.planned[0];
		placeStrip(context, id);
		await measureGrid(context);
		await context.planning.settled();
		const state = context.store.state;
		unplaceStrip(context, id);
		expect(context.store.state).toEqual(state);
	});
});

describe('line calibration', () => {
	it('needs a plan, then a placed piece, before it moves', async () => {
		const { context, printer } = createHarness();
		await expect(measureLineBefore(context)).rejects.toThrow('measure the grid first');
		await measureGrid(context);
		await context.planning.settled();
		await measureLineBefore(context);
		const sent = printer.sentScripts.length;
		await expect(measureLineAfter(context)).rejects.toThrow('placed first');
		expect(printer.sentScripts).toHaveLength(sent);
		placeStrip(context, context.store.state.planned[0].id);
		await measureLineAfter(context);
		await context.planning.settled();
		expect(context.store.state.rounds).toMatchObject([{ kind: 'line', addedIds: [1] }]);
		expect(context.store.state.fitted!.height).toBeCloseTo(0.07, 2);
	});

	it('removing the piece drops the round that measured it', async () => {
		const { context } = createHarness();
		await measureGrid(context);
		await context.planning.settled();
		await measureLineBefore(context);
		const { id } = context.store.state.planned[0];
		placeStrip(context, id);
		await measureLineAfter(context);
		await context.planning.settled();
		unplaceStrip(context, id);
		expect(context.store.state.rounds).toEqual([]);
		expect(context.store.state.lineScan).toBeNull();
		expect(context.store.state.fitted).toBeNull();
		expect(plannedGrid(context).points).toHaveLength(144);
	});
});
