import { OutOfReachError } from '../domain/errors.ts';
import { describe, expect, it } from 'vitest';
import { MeasurementError, NotReadyError } from './errors.ts';
import { readKlipperMeshText } from './import-klipper-mesh.ts';
import { measureGrid, plannedGrid } from './measure-grid.ts';
import { placeStrip, unplaceStrip } from './pieces.ts';
import { startSequence } from './prepare.ts';
import { probePoints } from './probe-points.ts';
import { updateSettings } from './session-files.ts';
import { createHarness, useKlipperMesh } from './testing/harness.ts';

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
		[{ printState: null }, 'Klipper does not say whether it is printing'],
		[{ printState: undefined }, 'Waiting for Klipper to say whether it is printing'],
		[{ homedAxes: 'xy' }, 'also needs to home all axes']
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
		await expect(readKlipperMeshText(context)).rejects.toThrow(NotReadyError);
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
		const sequence = startSequence(context, { onProgress: (message) => progress.push(message) });
		const points = [
			[100, 100],
			[110, 100],
			[120, 100]
		] as const;
		await probePoints(context, points, sequence);
		expect(progress).toEqual([
			'Grid: starting',
			'Grid: 1/3, about 2 min left',
			'Grid: 2/3, about 1 min left',
			'Grid: 3/3, about 0 min left'
		]);
	});

	it('counts heating time in the estimate, as the original does', async () => {
		const { context, printer, clock } = createHarness();
		updateSettings(context, {
			measureTemperature: 60,
			soakSeconds: 0,
			gridColumns: 3,
			gridRows: 3
		});
		const probe = printer.respond;
		printer.respond = (script) => {
			if (script.startsWith('M190')) clock.advance(9 * 60_000);
			if (script.includes('PROBE')) clock.advance(60_000);
			return probe(script);
		};
		const progress: string[] = [];
		await measureGrid(context, { onProgress: (message) => progress.push(message) });
		// 10 minutes for the first of 9 points: 8 more at that rate.
		expect(progress).toContain('Grid: 1/9, about 80 min left');
	});

	it('heats and soaks first and leaves the bed hot afterwards', async () => {
		const { context, printer } = createHarness();
		updateSettings(context, { measureTemperature: 60, soakSeconds: 2 });
		await measureGrid(context);
		await context.planning.settled();
		expect(printer.sentScripts.slice(0, 2)).toEqual(['M190 S60', 'G4 P2000']);
		expect(printer.sentScripts.at(-1)).toBe('G1 Z10 F900');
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
		await expect(probePoints(context, [[100, 100]], startSequence(context, {}))).resolves.toEqual([
			-0.125
		]);
		printer.respond = () => ['ok'];
		await expect(measureGrid(context)).rejects.toThrow(MeasurementError);
	});
});

describe('a grid the probe cannot reach', () => {
	it('starts where a probe behind and right of the nozzle can first touch', () => {
		const { context } = createHarness();
		updateSettings(context, { probeOffsetX: 30, probeOffsetY: 20 });
		// The nozzle stays 0.5 mm inside its travel, which starts at 0.
		expect(plannedGrid(context)).toMatchObject({ x0: 30.5, y0: 20.5 });
	});

	it('fails before anything is heated or moved', async () => {
		const { context, printer } = createHarness();
		updateSettings(context, { measureTemperature: 60, gridFromX: 999 });
		await expect(measureGrid(context)).rejects.toThrow(OutOfReachError);
		expect(printer.sentScripts).toEqual([]);
	});
});

describe('a Klipper mesh', () => {
	const meshHarness = () => {
		const harness = createHarness();
		harness.printer.objects = { bed_mesh: FLAT_MESH };
		return harness;
	};

	it('records the mesh like a grid, without needing homing', async () => {
		const { context, printer } = meshHarness();
		printer.currentStatus.homedAxes = '';
		await useKlipperMesh(context, 60);
		await context.planning.settled();
		const [measurement] = context.store.state.measurements;
		expect(measurement).toMatchObject({ columns: 3, rows: 3, source: 'mesh t', x0: 10, x1: 200 });
		expect(measurement.points[4]).toEqual([105, 105]);
		expect(measurement.heights[4]).toBe(0.2);
		expect(printer.sentScripts).toEqual([]);
	});

	it('shares the temperature rule with the probed grid', async () => {
		const { context, log } = meshHarness();
		await useKlipperMesh(context, 0);
		await context.planning.settled();
		placeStrip(context, context.store.state.planned[0].id);
		await useKlipperMesh(context, 60);
		await context.planning.settled();
		expect(context.store.state.rounds).toEqual([]);
		expect(log.join()).toContain('Temperature differs');
		expect(context.store.state.placed[0].pending).toBe(false);
	});

	it('records the temperature entered, not the heater target now', async () => {
		const { context, printer } = meshHarness();
		printer.currentStatus.bedTarget = 100;
		await useKlipperMesh(context, 55);
		await context.planning.settled();
		expect(context.store.state.measurements[0].bedTemperature).toBe(55);
		await expect(useKlipperMesh(context, NaN)).rejects.toThrow('from 0 to 150');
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
		await expect(useKlipperMesh(context, 60)).rejects.toThrow(message);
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
