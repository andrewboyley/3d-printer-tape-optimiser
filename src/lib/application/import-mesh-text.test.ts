import { describe, expect, it } from 'vitest';
import type { AppContext } from './context.ts';
import { importMesh, missingAnswers, previewMesh, type MeshAnswers } from './import-mesh-text.ts';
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

const importText = (context: AppContext, text: string, answers?: MeshAnswers) =>
	importMesh(context, previewMesh(context, text), answers);

const rows = (size: number) => Array(size).fill(Array(size).fill('0.1').join(' '));
const bilinear = (size: number) =>
	`Bilinear Leveling Grid:\n${[...Array(size).keys()].join(' ')}\n${rows(size)
		.map((row, i) => `${i} ${row}`)
		.join('\n')}`;
const prusa = `Num X,Y: 7,7\nZ search height: 5\nMeasured points:\n${rows(7).join('\n')}`;
const PLAIN = rows(3).join('\n');

describe('previewMesh', () => {
	it('asks nothing of a mesh with positions', () => {
		const { context } = createHarness();
		const preview = previewMesh(context, MESH);
		expect(preview).toMatchObject({ detected: 'Klipper bed mesh "t", 3×3 points', missing: [] });
		expect(preview.defaultArea).toBeUndefined();
		expect(context.store.state.measurements).toEqual([]);
	});

	it('suggests the whole bed for a Marlin bilinear grid', () => {
		const { context } = createHarness();
		const { originX, originY, bedWidth, bedDepth } = context.store.state.settings;
		expect(previewMesh(context, bilinear(5))).toMatchObject({
			detected: 'Marlin bilinear grid, 5×5 points',
			missing: ['area'],
			defaultArea: {
				meshMin: [originX, originY],
				meshMax: [originX + bedWidth, originY + bedDepth]
			}
		});
	});

	it('suggests where Prusa probes', () => {
		const { context } = createHarness();
		expect(previewMesh(context, prusa).defaultArea).toEqual({
			meshMin: [24, 6],
			meshMax: [228, 210]
		});
	});

	it('reuses the area of the last mesh only for the same size', () => {
		const { context } = createHarness();
		const area: MeshAnswers = { meshMin: [15, 20], meshMax: [205, 195] };
		importText(context, bilinear(5), area);
		expect(previewMesh(context, bilinear(5)).defaultArea).toEqual(area);
		expect(previewMesh(context, prusa).defaultArea?.meshMin).toEqual([24, 6]);
	});

	it('throws for text without a mesh', () => {
		const { context } = createHarness();
		expect(() => previewMesh(context, 'hello')).toThrow('No bed mesh found');
	});
});

describe('missingAnswers', () => {
	it('wants the row order of a plain grid and nothing else', () => {
		const { context } = createHarness();
		const preview = previewMesh(context, PLAIN);
		expect(preview.missing).toEqual(['area', 'rowOrder']);
		expect(missingAnswers(preview, {})).toBe('say which row is the front');
		expect(missingAnswers(preview, { frontRowFirst: false })).toBe('');
		expect(missingAnswers(previewMesh(context, MESH), {})).toBe('');
	});
});

describe('importMesh', () => {
	it('records and plans without a printer', () => {
		const { context, printer, log } = createHarness();
		printer.currentStatus.bedTarget = 60;
		printer.disconnect();
		importText(context, MESH, { source: 'printer.cfg' });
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
		importText(context, MESH);
		expect(context.store.state.measurements[0]).toMatchObject({
			bedTemperature: 60,
			source: 'mesh t'
		});
	});

	it('rejects a mesh that is too small and records nothing', () => {
		const { context } = createHarness();
		expect(() => importText(context, file([[0, 0]]))).toThrow('at least 3×3');
		expect(context.store.state.measurements).toEqual([]);
	});

	it('takes the area and row order a plain grid does not say', () => {
		const { context } = createHarness();
		const grid = '0 0 0\n0 0 0\n0.3 0.2 0.1';
		const area = { meshMin: [20, 30], meshMax: [200, 190] } as const;
		expect(() => importText(context, grid)).toThrow('where the mesh points are');
		expect(() => importText(context, grid, { meshMin: [20, 30], meshMax: [20, 190] })).toThrow(
			'maximum must be above'
		);
		expect(() => importText(context, grid, { meshMin: [20, 30], meshMax: [200, NaN] })).toThrow(
			'maximum must be above'
		);
		expect(() => importText(context, grid, { meshMin: [20, 30], meshMax: [200, 190] })).toThrow(
			'front or the back'
		);
		expect(context.store.state.measurements).toEqual([]);
		importText(context, grid, {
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
		expect(() => importText(context, MESH)).toThrow('Busy');
		await running;
	});
});
