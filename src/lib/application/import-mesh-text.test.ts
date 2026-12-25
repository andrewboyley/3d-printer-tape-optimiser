import { describe, expect, it } from 'vitest';
import { exampleMeshText } from '../domain/example-mesh.ts';
import type { AppContext } from './context.ts';
import { importMesh, missingAnswers, previewMesh, type MeshAnswers } from './import-mesh-text.ts';
import { measureGrid } from './measure-grid.ts';
import { placeStrip } from './pieces.ts';
import { exportSession, importSession, updateSettings } from './session-files.ts';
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

const importText = async (context: AppContext, text: string, answers?: MeshAnswers) => {
	importMesh(context, previewMesh(context, text), { bedTemperature: 60, ...answers });
	await context.planning.settled();
};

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
		expect(preview).toMatchObject({
			detected: 'Klipper bed mesh "t", 3×3 points',
			missing: ['bedTemperature']
		});
		expect(preview.defaultArea).toBeUndefined();
		expect(context.store.state.measurements).toEqual([]);
	});

	it('suggests the whole bed for a Marlin bilinear grid', () => {
		const { context } = createHarness();
		const { originX, originY, bedWidth, bedDepth } = context.store.state.settings;
		expect(previewMesh(context, bilinear(5))).toMatchObject({
			detected: 'Marlin bilinear grid, 5×5 points',
			missing: ['area', 'bedTemperature'],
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

	it('reuses the area of the last mesh only for the same size', async () => {
		const { context } = createHarness();
		// The area is in printer coordinates: the edges are not at 0.
		updateSettings(context, { originX: -5, originY: 3 });
		const area: MeshAnswers = { meshMin: [15, 20], meshMax: [205, 195] };
		await importText(context, bilinear(5), area);
		expect(previewMesh(context, bilinear(5)).defaultArea).toEqual(area);
		expect(previewMesh(context, prusa).defaultArea?.meshMin).toEqual([24, 6]);
	});

	it('throws for text without a mesh', () => {
		const { context } = createHarness();
		expect(() => previewMesh(context, 'hello')).toThrow('No bed mesh found');
	});
});

describe('missingAnswers', () => {
	it('wants the row order of a plain grid and the temperature', () => {
		const { context } = createHarness();
		const preview = previewMesh(context, PLAIN);
		expect(preview.missing).toEqual(['area', 'rowOrder', 'bedTemperature']);
		expect(missingAnswers(preview, {})).toBe('say which row is the front');
		expect(missingAnswers(preview, { frontRowFirst: false })).toBe('say how hot the bed was');
		expect(missingAnswers(preview, { frontRowFirst: false, bedTemperature: 0 })).toBe('');
		for (const bedTemperature of [-1, 151, NaN])
			expect(missingAnswers(previewMesh(context, MESH), { bedTemperature })).toBe(
				'Bed temperature must be a number from 0 to 150 °C'
			);
	});
});

describe('importMesh', () => {
	it('records and plans without a printer', async () => {
		const { context, printer, log } = createHarness();
		printer.disconnect();
		await importText(context, MESH, { source: 'printer.cfg' });
		const [measurement] = context.store.state.measurements;
		expect(measurement).toMatchObject({
			columns: 3,
			rows: 3,
			x0: 10,
			x1: 200,
			bedTemperature: 60,
			source: 'mesh t (file printer.cfg)'
		});
		expect(context.store.state.planSummary).not.toBeNull();
		expect(log.join()).toContain('imported mesh "t": 3×3 points');
	});

	it('records the temperature entered, not what the printer is set to now', async () => {
		const { context, printer } = createHarness();
		printer.currentStatus.bedTarget = 100;
		await importText(context, MESH, { bedTemperature: 0 });
		expect(context.store.state.measurements[0].bedTemperature).toBe(0);
	});

	it('refuses a mesh whose temperature is unknown or impossible', () => {
		const { context } = createHarness();
		const preview = previewMesh(context, MESH);
		expect(() => importMesh(context, preview)).toThrow('how hot the bed was');
		expect(() => importMesh(context, preview, { bedTemperature: 200 })).toThrow('from 0 to 150');
		expect(context.store.state.measurements).toEqual([]);
	});

	it('suggests the temperature of the last measurement, but never a 0', async () => {
		const { context } = createHarness();
		expect(previewMesh(context, MESH).defaultBedTemperature).toBeUndefined();
		await importText(context, MESH, { bedTemperature: 65 });
		expect(previewMesh(context, MESH).defaultBedTemperature).toBe(65);
		// Older versions recorded 0 for every pasted mesh without asking.
		await importText(context, MESH, { bedTemperature: 0 });
		const preview = previewMesh(context, MESH);
		expect(preview.defaultBedTemperature).toBeUndefined();
		expect(preview.missing).toContain('bedTemperature');
	});

	it('suggests 0 after a cold grid, which was not guessed', async () => {
		const { context } = createHarness();
		await measureGrid(context);
		expect(previewMesh(context, MESH).defaultBedTemperature).toBe(0);
	});

	it('still asks for the temperature after reopening a session with a 0 mesh', async () => {
		const first = createHarness().context;
		await importText(first, MESH, { bedTemperature: 0 });
		placeStrip(first, first.store.state.planned[0].id);
		const { context } = createHarness();
		importSession(context, exportSession(first));
		const preview = previewMesh(context, MESH);
		expect(preview.missing).toContain('bedTemperature');
		expect(preview.defaultBedTemperature).toBeUndefined();
	});

	it('asks nothing about the example and suggests nothing from it', async () => {
		const { context } = createHarness();
		const example = exampleMeshText(context.store.state.settings);
		const preview = previewMesh(context, example);
		expect(preview.missing).toEqual([]);
		importMesh(context, preview);
		await context.planning.settled();
		expect(context.store.state.measurements[0].bedTemperature).toBe(0);
		expect(previewMesh(context, MESH).defaultBedTemperature).toBeUndefined();
	});

	it('rejects a mesh that is too small and records nothing', async () => {
		const { context } = createHarness();
		await expect(importText(context, file([[0, 0]]))).rejects.toThrow('at least 3×3');
		expect(context.store.state.measurements).toEqual([]);
	});

	it('takes the area and row order a plain grid does not say', async () => {
		const { context } = createHarness();
		const grid = '0 0 0\n0 0 0\n0.3 0.2 0.1';
		const area = { meshMin: [20, 30], meshMax: [200, 190] } as const;
		await expect(importText(context, grid)).rejects.toThrow('where the mesh points are');
		await expect(
			importText(context, grid, { meshMin: [20, 30], meshMax: [20, 190] })
		).rejects.toThrow('maximum must be above');
		await expect(
			importText(context, grid, { meshMin: [20, 30], meshMax: [200, NaN] })
		).rejects.toThrow('maximum must be above');
		await expect(
			importText(context, grid, { meshMin: [20, 30], meshMax: [200, 190] })
		).rejects.toThrow('front or the back');
		expect(context.store.state.measurements).toEqual([]);
		await importText(context, grid, {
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
		await expect(importText(context, MESH)).rejects.toThrow('Busy');
		await running;
	});
});

describe('pasting the mesh already recorded', () => {
	it('is refused, and placed strips stay pending', async () => {
		const { context, log } = createHarness();
		const text = '0 0.1 0\n0 0.2 0\n0 0.1 0';
		const answers = {
			meshMin: [10, 10],
			meshMax: [220, 220],
			frontRowFirst: true,
			bedTemperature: 60
		} as const;
		importMesh(context, previewMesh(context, text), answers);
		await context.planning.settled();
		placeStrip(context, context.store.state.planned[0].id);

		const logged = [...log];
		expect(() => importMesh(context, previewMesh(context, text), answers)).toThrow(
			/already recorded/i
		);
		expect(log).toEqual(logged);
		expect(context.store.state.measurements).toHaveLength(1);
		expect(context.store.state.placed[0].pending).toBe(true);
	});
});
