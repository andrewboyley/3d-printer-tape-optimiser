import { describe, expect, it } from 'vitest';
import { readKlipperMeshText } from './import-klipper-mesh.ts';
import { importMesh, previewMesh } from './import-mesh-text.ts';
import { klipperMeshes } from './klipper-meshes.ts';
import { placeStrip } from './pieces.ts';
import type { KlipperBedMesh } from './ports/printer-port.ts';
import { createHarness, useKlipperMesh } from './testing/harness.ts';

/** `bed_mesh` as Klipper reports it: klippy/extras/bed_mesh.py, `update_status` and `ProfileManager`. */
const NOTHING_LOADED = {
	profile_name: '',
	mesh_min: [0, 0],
	mesh_max: [0, 0],
	probed_matrix: [[]],
	profiles: {}
} satisfies KlipperBedMesh;

const POINTS = [
	[0, 0.1, 0],
	[0, 0.2, 0],
	[0, 0.1, 0]
];

const profile = (points: unknown = POINTS, params: object = {}) => ({
	points,
	mesh_params: {
		min_x: 10,
		max_x: 220,
		min_y: 10,
		max_y: 220,
		x_count: 3,
		y_count: 3,
		mesh_x_pps: 2,
		mesh_y_pps: 2,
		algo: 'lagrange',
		tension: 0.2,
		...params
	}
});

function klipperHas(bedMesh: KlipperBedMesh) {
	const harness = createHarness();
	harness.printer.update({ bedMesh });
	harness.printer.objects = { bed_mesh: bedMesh };
	return harness;
}

describe('a mesh Klipper has saved but not loaded', () => {
	const restarted = { ...NOTHING_LOADED, profiles: { default: profile() } };

	it('is offered, marked as saved, with its points and area', () => {
		const { context } = klipperHas(restarted);
		expect(klipperMeshes(context)).toMatchObject([
			{
				name: 'default',
				saved: 'default',
				loaded: false,
				columns: 3,
				rows: 3,
				area: { x0: 10, x1: 220, y0: 10, y1: 220 }
			}
		]);
	});

	it('is recorded without a single command to the printer', async () => {
		const { context, printer } = klipperHas(restarted);
		await useKlipperMesh(context, 60, 'default');
		expect(context.store.state.measurements).toMatchObject([
			{ source: 'mesh default', columns: 3, rows: 3, x0: 10, x1: 220, bedTemperature: 60 }
		]);
		expect(printer.sentScripts).toEqual([]);
	});
});

describe('the choices', () => {
	const loaded = {
		profile_name: 'default',
		mesh_min: [10, 10],
		mesh_max: [220, 220],
		probed_matrix: POINTS,
		profiles: { default: profile() }
	};

	it('show a loaded mesh that is also saved only once, first', () => {
		const { context } = klipperHas({
			...loaded,
			profiles: {
				cold: profile([
					[1, 1, 1],
					[1, 1, 1],
					[1, 1, 1]
				]),
				default: profile()
			}
		});
		expect(klipperMeshes(context)).toMatchObject([
			{ name: 'default', loaded: true, saved: 'default' },
			{ name: 'cold', loaded: false, saved: 'cold' }
		]);
	});

	it('keep a loaded mesh apart from a saved one with the same heights elsewhere', () => {
		const { context } = klipperHas({ ...loaded, mesh_min: [50, 50] });
		expect(klipperMeshes(context)).toHaveLength(2);
	});

	it('offer every saved profile, and nothing when there is no mesh', () => {
		const { context } = klipperHas({
			...NOTHING_LOADED,
			profiles: { a: profile(), b: profile() }
		});
		expect(klipperMeshes(context).map((mesh) => mesh.name)).toEqual(['a', 'b']);
		expect(klipperMeshes(klipperHas(NOTHING_LOADED).context)).toEqual([]);
		expect(klipperMeshes(createHarness().context)).toEqual([]);
	});

	it.each([
		['not an object', 'junk'],
		['nothing', null],
		['no points', profile(undefined, {}) && { mesh_params: profile().mesh_params }],
		['no parameters', { points: POINTS }],
		[
			'rows of unequal length',
			profile([
				[0, 0, 0],
				[0, 0],
				[0, 0, 0]
			])
		],
		[
			'text for heights',
			profile([
				['a', 'b', 'c'],
				[0, 0, 0],
				[0, 0, 0]
			])
		],
		[
			'fewer than 3×3 points',
			profile([
				[0, 0],
				[0, 0]
			])
		],
		['an area that is not a number', profile(POINTS, { max_x: 'wide' })]
	])('leave out a saved profile with %s, keeping the good one', async (_, broken) => {
		const { context } = klipperHas({
			...NOTHING_LOADED,
			profiles: { broken, good: profile() }
		});
		expect(klipperMeshes(context).map((mesh) => mesh.name)).toEqual(['good']);
		await expect(readKlipperMeshText(context, 'broken')).rejects.toThrow('broken');
		expect(context.store.state.measurements).toEqual([]);
	});
});

describe('the same mesh again', () => {
	const loaded = {
		profile_name: 'default',
		mesh_min: [10, 10],
		mesh_max: [220, 220],
		probed_matrix: POINTS
	};

	it('is not recorded, and leaves placed strips pending', async () => {
		const { context, clock } = klipperHas(loaded);
		await useKlipperMesh(context, 60);
		placeStrip(context, context.store.state.planned[0].id);
		clock.advance(60_000);

		await expect(useKlipperMesh(context, 60)).rejects.toThrow(/already recorded.*Run a new one/i);
		expect(context.store.state.measurements).toHaveLength(1);
		expect(context.store.state.placed[0].pending).toBe(true);
	});
});

describe('loading Klipper’s mesh into the paste box', () => {
	// Four points across, three deep, no two heights alike: a flip or a transpose would show.
	const matrix = [
		[0.011, 0.022, 0.033, 0.044],
		[0.111, 0.122, 0.133, 0.144],
		[0.211, 0.222, 0.233, 0.2440000000000001]
	];
	const bedMesh = {
		profile_name: 'default',
		mesh_min: [14.999999999999972, 15],
		mesh_max: [195, 215],
		probed_matrix: matrix
	};

	it('gives a text with exactly Klipper’s heights and positions, and records nothing', async () => {
		const { context, printer } = klipperHas(bedMesh);

		const preview = previewMesh(context, await readKlipperMeshText(context));

		expect(preview.mesh).toMatchObject({
			profile: 'default',
			meshMin: [14.999999999999972, 15],
			meshMax: [195, 215],
			matrix
		});
		expect(preview.missing).toEqual(['bedTemperature']);
		expect(context.store.state.measurements).toEqual([]);
		expect(printer.sentScripts).toEqual([]);

		importMesh(context, preview, { bedTemperature: 60 });
		const [measurement] = context.store.state.measurements;
		expect(measurement).toMatchObject({ columns: 4, rows: 3, source: 'mesh default' });
		expect(measurement.heights).toEqual(matrix.flat());
		expect([measurement.points[1], measurement.points[4]]).toEqual([
			[75, 15],
			[15, 115]
		]);
	});
});
