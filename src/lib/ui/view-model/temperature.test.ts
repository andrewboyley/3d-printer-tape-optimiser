import { describe, expect, it } from 'vitest';
import { importMesh, previewMesh } from '../../application/import-mesh-text.ts';
import { placeStrip } from '../../application/pieces.ts';
import { createHarness } from '../../application/testing/harness.ts';
import { temperatureWarning } from './reports.ts';

const MESH = JSON.stringify({
	mesh_min: [10, 10],
	mesh_max: [200, 200],
	probed_matrix: [
		[0, 0.1, 0],
		[0, 0.2, 0],
		[0, 0.1, 0]
	]
});

async function taped(bedTemperature: number) {
	const { context } = createHarness();
	importMesh(context, previewMesh(context, MESH), { bedTemperature });
	await context.planning.settled();
	placeStrip(context, context.store.state.planned[0].id);
	return context;
}

describe('a different bed temperature', () => {
	it('is warned about while strips wait to be measured', async () => {
		const { state } = (await taped(60)).store;
		expect(temperatureWarning(state, 60)).toBe('');
		expect(temperatureWarning(state, 61)).toMatch(/60 °C.*can’t be compared/);
		const unplaced = { ...state, placed: [] };
		expect(temperatureWarning(unplaced, 61)).toBe('');
	});

	it('explains a 0 that may never have been asked for', async () => {
		expect(temperatureWarning((await taped(0)).store.state, 60)).toContain(
			'older versions put that without asking'
		);
	});
});
