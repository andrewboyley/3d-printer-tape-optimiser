import { describe, expect, it } from 'vitest';
import { importMeshFile } from './import-mesh-file.ts';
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

describe('importMeshFile', () => {
	it('records and plans without a printer', () => {
		const { context, printer, log } = createHarness();
		printer.currentStatus.bedTarget = 60;
		printer.disconnect();
		importMeshFile(context, MESH, 'printer.cfg');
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
		expect(log[0]).toContain('imported Klipper mesh "t": 3×3 points');
	});

	it('takes the bed target from a connected printer', () => {
		const { context, printer } = createHarness();
		printer.currentStatus.bedTarget = 60;
		importMeshFile(context, MESH);
		expect(context.store.state.measurements[0]).toMatchObject({
			bedTemperature: 60,
			source: 'mesh t'
		});
	});

	it('rejects a mesh that is too small and records nothing', () => {
		const { context } = createHarness();
		expect(() => importMeshFile(context, file([[0, 0]]))).toThrow('at least 3×3');
		expect(context.store.state.measurements).toEqual([]);
	});

	it('is refused while busy', async () => {
		const { context } = createHarness();
		const running = context.activity.run(async () => {});
		expect(() => importMeshFile(context, MESH)).toThrow('Busy');
		await running;
	});
});
