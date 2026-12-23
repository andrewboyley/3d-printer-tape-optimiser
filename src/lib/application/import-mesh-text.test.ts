import { describe, expect, it } from 'vitest';
import { importMeshText } from './import-mesh-text.ts';
import { createHarness } from './testing/harness.ts';

const file = (matrix: number[][]) =>
	JSON.stringify({
		profile_name: 't',
		mesh_min: [10, 10],
		mesh_max: [200, 200],
		probed_matrix: matrix
	});

const MESH = file([
	[0, 0.1, 0],
	[0, 0.2, 0],
	[0, 0.1, 0]
]);

describe('importMeshText', () => {
	it('records and plans without a printer', () => {
		const { context, printer, log } = createHarness();
		printer.currentStatus.bedTarget = 60;
		printer.disconnect();
		importMeshText(context, MESH, { source: 'printer.cfg' });
		const [measurement] = context.store.state.measurements;
		expect(measurement).toMatchObject({
			columns: 3,
			rows: 3,
			x0: 10,
			x1: 200,
			bedTemperature: 0,
			source: 'mesh t (file printer.cfg)'
		});
		expect(context.store.state.planSummary).not.toBeNull();
		expect(log[0]).toContain('imported mesh "t": 3×3 points');
	});

	it('takes the bed target from a connected printer', () => {
		const { context, printer } = createHarness();
		printer.currentStatus.bedTarget = 60;
		importMeshText(context, MESH);
		expect(context.store.state.measurements[0]).toMatchObject({
			bedTemperature: 60,
			source: 'mesh t'
		});
	});

	it('rejects a mesh that is too small and records nothing', () => {
		const { context } = createHarness();
		expect(() => importMeshText(context, file([[0, 0]]))).toThrow('at least 3×3');
		expect(context.store.state.measurements).toEqual([]);
	});

	it('takes the area and row order a plain grid does not say', () => {
		const { context } = createHarness();
		const grid = '0 0 0\n0 0 0\n0.3 0.2 0.1';
		const area = { meshMin: [20, 30], meshMax: [200, 190] } as const;
		expect(() => importMeshText(context, grid)).toThrow('where the mesh points are');
		expect(() => importMeshText(context, grid, { meshMin: [20, 30], meshMax: [20, 190] })).toThrow(
			'maximum must be above'
		);
		expect(() => importMeshText(context, grid, { meshMin: [20, 30], meshMax: [200, NaN] })).toThrow(
			'maximum must be above'
		);
		expect(() => importMeshText(context, grid, { meshMin: [20, 30], meshMax: [200, 190] })).toThrow(
			'front or the back'
		);
		expect(context.store.state.measurements).toEqual([]);
		importMeshText(context, grid, {
			meshMin: [...area.meshMin],
			meshMax: [...area.meshMax],
			frontRowFirst: false
		});
		expect(context.store.state.measurements[0]).toMatchObject({
			x0: 20,
			y1: 190,
			heights: [0.3, 0.2, 0.1, 0, 0, 0, 0, 0, 0]
		});
	});

	it('is refused while busy', async () => {
		const { context } = createHarness();
		const running = context.activity.run(async () => {});
		expect(() => importMeshText(context, MESH)).toThrow('Busy');
		await running;
	});
});
