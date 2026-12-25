import { describe, expect, it } from 'vitest';
import { exampleMeshText } from '../domain/example-mesh.ts';
import { NotReadyError } from './errors.ts';
import { importMesh, previewMesh } from './import-mesh-text.ts';
import { applyEdgeCheck } from './machine-actions.ts';
import { measureGrid } from './measure-grid.ts';
import { placeStrip, unplaceAllStrips, unplaceStrip } from './pieces.ts';
import {
	exportSession,
	importSession,
	resetSession,
	startOver,
	updateSettings
} from './session-files.ts';
import { createHarness } from './testing/harness.ts';

type Harness = ReturnType<typeof createHarness>;

async function measured() {
	const harness = createHarness();
	await measureGrid(harness.context);
	await harness.context.planning.settled();
	return harness;
}

const placeFirst = ({ context }: Harness, count: number) => {
	for (const { id } of context.store.state.planned.slice(0, count)) placeStrip(context, id);
};

describe('unplaceAllStrips', () => {
	it('returns every unmeasured strip to the plan in order', async () => {
		const harness = await measured();
		const { context } = harness;
		const before = context.store.state.planned;
		placeFirst(harness, 3);
		unplaceAllStrips(context);
		expect(context.store.state.planned).toEqual(before);
		expect(context.store.state.placed).toEqual([]);
	});

	it('leaves measured strips alone', async () => {
		const harness = await measured();
		const { context } = harness;
		placeFirst(harness, 1);
		await measureGrid(context);
		await context.planning.settled();
		const kept = context.store.state.placed;
		const plan = context.store.state.planned;
		placeFirst(harness, 2);
		unplaceAllStrips(context);
		expect(context.store.state.placed).toEqual(kept);
		expect(context.store.state.planned).toEqual(plan);
	});
});

describe('tape lying under other tape', () => {
	const on = (id: number, x0: number) => ({
		id,
		number: id,
		x0,
		x1: x0 + 100,
		y0: 0,
		y1: 48,
		stripWidth: 48,
		pending: true
	});
	const stacked = () => {
		const { context } = createHarness();
		context.store.replace({ ...context.store.state, placed: [on(1, 0), on(2, 50)] });
		return context;
	};

	it('cannot be peeled off before what lies on it', () => {
		const context = stacked();
		expect(() => unplaceStrip(context, 1)).toThrow('Peel off ✓2 first');
		expect(context.store.state.placed).toHaveLength(2);
	});

	it('stays when a line scan of an older version measured what lies on it', () => {
		const context = stacked();
		const scanned = { kind: 'line' as const, points: [], rise: [], addedIds: [2] };
		context.store.replace({ ...context.store.state, rounds: [scanned] });
		unplaceAllStrips(context);
		expect(context.store.state.placed).toHaveLength(2);
	});
});

describe('startOver', () => {
	it('keeps every setting, clears the rest and stays so after a reload', async () => {
		const harness = await measured();
		const { context, storage } = harness;
		updateSettings(context, { tapeCost: 100, bedWidth: 230, host: 'printer.local' });
		placeFirst(harness, 1);
		await measureGrid(context);
		await context.planning.settled();
		const { settings } = context.store.state;
		startOver(context);
		const empty = createHarness().context.store.state;
		expect(context.store.state).toEqual({ ...empty, settings });
		expect(createHarness(storage).context.store.state).toEqual({ ...empty, settings });
	});

	it('waits for the printer', async () => {
		const { context } = createHarness();
		const file = exportSession(context);
		const running = measureGrid(context);
		expect(() => startOver(context)).toThrow(NotReadyError);
		expect(() => resetSession(context)).toThrow(NotReadyError);
		expect(() => importSession(context, file)).toThrow(NotReadyError);
		expect(() => applyEdgeCheck(context, 62, 59)).toThrow(NotReadyError);
		expect(() => unplaceAllStrips(context)).toThrow(NotReadyError);
		await running;
	});
});

describe('the example mesh', () => {
	const read = async ({ context }: Harness, text: string) => {
		importMesh(context, previewMesh(context, text), { bedTemperature: 60 });
		await context.planning.settled();
	};
	const example = ({ context }: Harness) => exampleMeshText(context.store.state.settings);
	/** As large as the example and at the same points, but not it. */
	const real = (harness: Harness) =>
		example(harness)
			.replace('[bed_mesh example]', '[bed_mesh default]')
			.replace(/-?0\.\d{6}/, '0.123456');

	it.each([
		['a real mesh after the example', example, real],
		['the example over a real mesh', real, example]
	])('is not compared: %s', async (_, first, second) => {
		const harness = createHarness();
		await read(harness, first(harness));
		placeFirst(harness, 2);
		await read(harness, second(harness));
		const { state } = harness.context.store;
		expect(state.measurements).toHaveLength(1);
		expect(state.placed).toEqual([]);
		expect(state.rounds).toEqual([]);
		expect(state.planned[0].number).toBe(1);
	});

	it('is cleared before a probed grid too', async () => {
		const harness = createHarness();
		await read(harness, example(harness));
		placeFirst(harness, 1);
		await measureGrid(harness.context);
		await harness.context.planning.settled();
		expect(harness.context.store.state.placed).toEqual([]);
		expect(harness.context.store.state.measurements).toHaveLength(1);
	});

	it('leaves two real meshes comparable', async () => {
		const harness = createHarness();
		await read(harness, real(harness));
		placeFirst(harness, 1);
		await read(harness, real(harness).replace('0.123456', '0.173456'));
		expect(harness.context.store.state.rounds).toHaveLength(1);
	});
});
