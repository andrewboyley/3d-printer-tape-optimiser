import { latticeGrid } from '../../domain/sampling.ts';
import { describe, expect, it } from 'vitest';
import type { Grid } from '../../domain/sampling.ts';
import {
	badgeAt,
	exaggeration,
	extremesOf,
	spreadLabels,
	START_VIEW,
	stripPatches,
	surfaceOf,
	toWorld
} from './bed-3d.ts';
import { heatColour, type HeightMap } from './height-map.ts';
import { groupStrips } from './strips.ts';

const bed = { bedWidth: 200, bedDepth: 100 };
const grid: Grid = {
	x0: 10,
	x1: 190,
	y0: 10,
	y1: 90,
	columns: 2,
	rows: 2,
	points: [
		[10, 10],
		[190, 10],
		[10, 90],
		[190, 90]
	]
};
/** Front left low, back right high. */
const map: HeightMap = {
	grid,
	values: [-0.1, 0, 0, 0.1],
	what: 'height',
	planned: false,
	scale: 0.1
};

const vertices = (positions: number[]) =>
	Array.from({ length: positions.length / 3 }, (_, i) => positions.slice(3 * i, 3 * i + 3));
const piece = (id: number, x0: number, x1: number, y0: number, y1: number, number = id) => ({
	id,
	number,
	x0,
	x1,
	y0,
	y1
});

describe('orientation', () => {
	it('puts LEFT at -x, FRONT at +z and height up', () => {
		expect(toWorld(bed, [0, 0], 0.1, 100)).toEqual([-100, 10, 50]);
		expect(toWorld(bed, [200, 100], 0, 100)).toEqual([100, 0, -50]);
	});

	it('starts in front, so the front left of the bed is on the left and nearer', () => {
		const { azimuth } = START_VIEW;
		const right = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
		const towardsViewer = [Math.sin(azimuth), 0, Math.cos(azimuth)];
		const dot = (a: number[], b: number[]) => a[0] * b[0] + a[2] * b[2];
		const frontLeft = toWorld(bed, [0, 0], 0, 1);
		const frontRight = toWorld(bed, [200, 0], 0, 1);
		const backLeft = toWorld(bed, [0, 100], 0, 1);
		expect(dot(frontLeft, right)).toBeLessThan(dot(frontRight, right));
		expect(dot(frontLeft, towardsViewer)).toBeGreaterThan(dot(backLeft, towardsViewer));
		expect(Math.abs(azimuth)).toBeLessThan(Math.PI / 4);
	});
});

describe('exaggeration', () => {
	it('is a round number that keeps the full colour height near a tenth of the bed', () => {
		expect(exaggeration(0.2, { bedWidth: 235, bedDepth: 235 })).toBe(100);
		expect(exaggeration(0.4, { bedWidth: 235, bedDepth: 235 })).toBe(50);
	});

	it('leaves a nearly flat bed looking nearly flat: the scale never goes under 0.05 mm', () => {
		const factor = exaggeration(0.05, { bedWidth: 235, bedDepth: 235 });
		expect(factor).toBe(200);
		expect(0.01 * factor).toBeLessThan(0.01 * 235);
	});
});

describe('surface', () => {
	const surface = surfaceOf(map, bed, 100);

	it('covers the measured area only', () => {
		const xs = vertices(surface.positions).map(([x]) => x + 100);
		const ys = vertices(surface.positions).map(([, , z]) => 50 - z);
		expect([Math.min(...xs), Math.max(...xs)]).toEqual([10, 190]);
		expect([Math.min(...ys), Math.max(...ys)]).toEqual([10, 90]);
	});

	it('has the heights and colours of the 2D map', () => {
		const [first] = vertices(surface.positions);
		expect(first).toEqual([-90, -10, 40]);
		const rgb = heatColour(-0.1, 0.1).match(/\d+/g)!.map(Number);
		expect(surface.colours.slice(0, 3).map((value) => value * 255)).toEqual(rgb);
		expect(Math.max(...surface.indices)).toBeLessThan(surface.positions.length / 3);
	});

	it('keeps to a bounded number of triangles on a big bed', () => {
		const big = { ...map, grid: latticeGrid({ x0: 0, x1: 1500, y0: 0, y1: 1500 }, 2, 2) };
		const huge = surfaceOf(big, { bedWidth: 1500, bedDepth: 1500 }, 100);
		expect(huge.positions.length / 3).toBeLessThanOrEqual(101 * 101);
	});
});

describe('strip patches', () => {
	const groups = groupStrips(
		[{ ...piece(1, 0, 50, 0, 48), pending: false }],
		[piece(2, 20, 120, 20, 68, 1), piece(3, 20, 120, 20, 68, 1), piece(4, 100, 148, 20, 80, 2)]
	);
	const patches = stripPatches(groups, map, bed, 100);
	const byLabel = (label: string) => patches.find((patch) => patch.text.startsWith(label))!;
	/** Lift above the surface at the patch's first corner. */
	const lift = (positions: number[]) => positions[1];

	it('lists them in the order they are stuck, with their own labels and colours', () => {
		expect(patches.map((patch) => patch.text)).toEqual(['✓1', '1 ×2', '2']);
		expect(patches.map((patch) => patch.colour)).toEqual([
			groups.placed[0].colour,
			groups.planned[0].colour,
			groups.planned[1].colour
		]);
	});

	it('stacks planned layers above what they overlap', () => {
		expect(byLabel('1 ×2').levels).toEqual([1, 2]);
		expect(byLabel('2').levels).toEqual([3]);
	});

	it('lays placed strips flat on the surface, which already includes them', () => {
		expect(byLabel('✓').levels).toEqual([0]);
		const flush = lift(byLabel('✓').layers[0].positions);
		// Its front left is outside the measured area: level with the nearest measured point.
		expect(flush).toBeGreaterThan(-10);
		expect(flush).toBeLessThan(-9.5);
	});

	it('lays planned strips flat on predicted heights, which already count them', () => {
		const predicted = stripPatches(groups, { ...map, what: 'predicted', planned: true }, bed, 100);
		expect(predicted.map((patch) => patch.levels)).toEqual([[0], [0], [0]]);
	});

	it('floats planned strips on predicted heights that only include placed tape', () => {
		const placedOnly = stripPatches(groups, { ...map, what: 'predicted' }, bed, 100, 'x');
		expect(placedOnly.map((patch) => patch.levels)).toEqual(patches.map((patch) => patch.levels));
	});

	it('marks the next strip', () => {
		const key = groups.planned[0].key;
		const marked = stripPatches(groups, map, bed, 100, key).filter((patch) => patch.next);
		expect(marked.map((patch) => patch.key)).toEqual([key]);
	});

	it('works before any measurement', () => {
		expect(stripPatches(groups, null, bed, 100)[0].layers[0].positions[1]).toBeLessThan(1);
	});
});

describe('low and high', () => {
	it('says where they are', () => {
		const { spots, text } = extremesOf(map);
		expect(spots?.low).toEqual({ at: [10, 10], value: -0.1, where: 'front left' });
		expect(text).toBe('Lowest: front left (-0.100 mm). Highest: back right (+0.100 mm).');
	});

	it('names edges and the middle of a finer grid', () => {
		const xs = [10, 100, 190];
		const ys = [10, 50, 90];
		const points = ys.flatMap((y) => xs.map((x) => [x, y] as const));
		const bowl: HeightMap = {
			...map,
			grid: { ...grid, columns: 3, rows: 3, points },
			values: [0, 0, 0, 0, -0.1, 0, 0, 0.1, 0]
		};
		expect(extremesOf(bowl).text).toContain('Lowest: middle');
		expect(extremesOf(bowl).text).toContain('Highest: back edge');
	});

	it('names every place that ties', () => {
		expect(extremesOf({ ...map, values: [-0.1, -0.098, 0.1, 0.1] }).text).toBe(
			'Lowest: front left and front right (-0.100 mm). Highest: back left and back right (+0.100 mm).'
		);
	});

	it('gives the four measured corners', () => {
		expect(extremesOf(map).corners.map(({ where, value }) => [where, value])).toEqual([
			['front left', -0.1],
			['front right', 0],
			['back left', 0],
			['back right', 0.1]
		]);
	});

	it('picks nothing out on a flat bed', () => {
		expect(extremesOf({ ...map, values: [0, 0.01, -0.005, 0] }).spots).toBeNull();
	});
});

describe('strip numbers', () => {
	it('move to the nearest free place instead of covering each other', () => {
		const placed = spreadLabels([
			[100, 100],
			[110, 105],
			[200, 100]
		]);
		expect(placed[0]).toEqual([100, 100]);
		expect(placed[1]).toEqual([110, 127]);
		expect(placed[2]).toEqual([200, 100]);
	});

	it('stay inside the stage, and still apart', () => {
		const stage = { width: 300, height: 200 };
		const [first, second] = spreadLabels(
			[
				[299, 1],
				[299, 1]
			],
			[],
			stage
		);
		expect(first).toEqual([276, 12]);
		expect(second[0]).toBeLessThanOrEqual(276);
		expect(second[1]).toBeGreaterThanOrEqual(12);
		expect(second).not.toEqual(first);
	});

	it('keep clear of labels that stay put', () => {
		expect(spreadLabels([[100, 100]], [[100, 100]])).toEqual([[100, 78]]);
	});
});

describe('tapping a number', () => {
	const badges = [
		{ key: 'under', at: [100, 100] as const },
		{ key: 'over', at: [110, 100] as const }
	];

	it('finds the one on top, else nothing', () => {
		expect(badgeAt(badges, [105, 100])).toBe('over');
		expect(badgeAt(badges, [88, 100])).toBe('under');
		expect(badgeAt(badges, [200, 100])).toBeUndefined();
	});
});
