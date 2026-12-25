import { describe, expect, it } from 'vitest';
import type { Grid } from '../../domain/sampling.ts';
import {
	badgeAt,
	bedLabels,
	exaggeration,
	extremesOf,
	START_VIEW,
	stripPatches,
	surfaceOf,
	toWorld
} from './bed-3d.ts';
import { heatColour, type HeightMap } from './height-map.ts';
import { groupStrips, stripLook } from './strips.ts';
import type { Point } from '../../domain/types.ts';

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
		// The front left, 0.1 mm low, a hundred times over.
		expect(first[1]).toBe(-10);
		const rgb = heatColour(-0.1, 0.1).match(/\d+/g)!.map(Number);
		expect(surface.colours.slice(0, 3).map((value) => value * 255)).toEqual(rgb);
		expect(Math.max(...surface.indices)).toBeLessThan(surface.positions.length / 3);
	});
});

describe('strip patches', () => {
	const groups = groupStrips(
		[{ ...piece(1, 0, 50, 0, 48), pending: false }],
		[piece(2, 20, 120, 20, 68, 1), piece(3, 20, 120, 20, 68, 1), piece(4, 100, 148, 20, 80, 2)]
	);
	const patches = stripPatches(groups, map, bed, 100);
	const byLabel = (label: string) => patches.find((patch) => patch.group.label.startsWith(label))!;
	/** Lift above the surface at the patch's first corner. */
	const lift = (positions: number[]) => positions[1];

	it('lists them in the order they are stuck, in their own colours', () => {
		expect(patches.map((patch) => patch.group.label)).toEqual(['✓1', '1', '2']);
		expect(patches.map((patch) => patch.colour)).toEqual([
			groups.placed[0].colour,
			groups.planned[0].colour,
			groups.planned[1].colour
		]);
	});

	it('stacks planned layers above what they overlap', () => {
		expect(byLabel('1').levels).toEqual([1, 2]);
		expect(byLabel('2').levels).toEqual([3]);
	});

	it('lays placed strips flat on the surface, which already includes them', () => {
		expect(byLabel('✓').levels).toEqual([0]);
		const flush = lift(byLabel('✓').layers[0].positions);
		// Its front left is outside the measured area: level with the nearest measured point.
		// That point is 0.1 mm low, drawn a hundred times over.
		expect(flush).toBeCloseTo(-10, 0);
	});

	it('lays planned strips flat on predicted heights, which already count them', () => {
		const predicted = stripPatches(groups, { ...map, what: 'predicted', planned: true }, bed, 100);
		expect(predicted.map((patch) => patch.levels)).toEqual([[0], [0], [0]]);
	});

	it('floats planned strips on predicted heights that only include placed tape', () => {
		const placedOnly = stripPatches(groups, { ...map, what: 'predicted' }, bed, 100);
		expect(placedOnly.map((patch) => patch.levels)).toEqual(patches.map((patch) => patch.levels));
	});

	it('works before any measurement', () => {
		const flat = stripPatches(groups, null, bed, 100);
		expect(flat.map((patch) => patch.levels)).toEqual([[0], [1, 2], [3]]);
		expect(flat[0].layers[0].positions[1]).toBeGreaterThan(0);
		expect(flat[0].layers[0].positions[1]).toBeLessThan(1);
	});
});

describe('low and high', () => {
	it('says where they are', () => {
		const { spots, text } = extremesOf(map);
		expect(spots?.low).toEqual({ at: [10, 10], value: -0.1, where: 'front left' });
		expect(text).toMatch(/Lowest: front left \(-0\.100 mm\).*Highest: back right \(\+0\.100 mm\)/);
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
		const { text } = extremesOf({ ...map, values: [-0.1, -0.098, 0.1, 0.1] });
		expect(text).toMatch(/front left and front right.*back left and back right/);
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

describe('labels', () => {
	const stage = { width: 600, height: 300 };
	/** Looking straight down, the bed in the middle of the stage. */
	const project = ([x, , z]: readonly number[]) => [x + 300, z + 150] as const;
	const groups = groupStrips(
		[],
		[piece(1, 20, 120, 20, 68), piece(2, 30, 110, 20, 68), piece(3, 140, 190, 20, 80)]
	);
	const idle = { selected: null, hovered: null, next: null };
	const strips = stripPatches(groups, map, bed, 100).map((patch) => ({
		...patch,
		look: stripLook(patch.group, idle)
	}));
	const [one, two, three] = strips.map((strip) => strip.key);
	const view = {
		project,
		stage,
		bed,
		factor: 100,
		extremes: extremesOf(map),
		strips,
		selected: null,
		hovered: null
	};
	const texts = (labels: readonly { text: string }[]) => labels.map((label) => label.text);
	const numbers = (labels: readonly { look: { text: string } }[]) =>
		labels.map((label) => label.look.text);
	const apart = (a: Point, b: Point) => Math.abs(a[0] - b[0]) >= 30 || Math.abs(a[1] - b[1]) >= 20;

	it('names the front and left edges and every corner height', () => {
		const { edges, spots, strips } = bedLabels(view);
		expect(texts(edges)).toEqual(['FRONT (you)', 'LEFT']);
		expect(texts(spots)).toEqual(['-0.100', '0.000', '0.000', '+0.100']);
		expect(numbers(strips)).toEqual(['1', '2', '3']);
	});

	it('gives a corner that is also the lowest point one label', () => {
		const { spots } = bedLabels(view);
		expect(spots.filter((spot) => spot.text.includes('-0.100'))).toHaveLength(1);
	});

	it('names a lowest or highest point that is not in a corner', () => {
		const points = [10, 50, 90].flatMap((y) => [10, 100, 190].map((x) => [x, y] as const));
		const bowl: HeightMap = {
			...map,
			grid: { ...grid, columns: 3, rows: 3, points },
			values: [0, 0, 0, 0, -0.1, 0, 0, 0.1, 0]
		};
		const { spots } = bedLabels({ ...view, extremes: extremesOf(bowl) });
		expect(texts(spots).slice(4)).toEqual(['low -0.100', 'high +0.100']);
	});

	it('labels nothing outside the picture', () => {
		// Moved so far that only the bed's right part is left.
		const moved = ([x, y, z]: readonly number[]) => {
			const [a, b] = project([x, y, z]);
			return [a - 330, b] as const;
		};
		const { edges, spots, strips } = bedLabels({ ...view, project: moved });
		expect(texts(edges)).toEqual([]);
		expect(texts(spots)).toEqual(['0.000', '+0.100']);
		expect(numbers(strips)).toEqual(['3']);
	});

	it('keeps numbers clear of each other and of the heights, and ties a moved one to its strip', () => {
		const flat = () => [300, 150] as const;
		const { spots, strips } = bedLabels({ ...view, project: flat });
		for (const [i, strip] of strips.entries()) {
			for (const other of [...spots, ...strips.slice(i + 1)])
				expect(apart(strip.at, other.at)).toBe(true);
			expect(strip.from).toEqual([300, 150]);
		}
		expect(bedLabels({ ...view, strips: [view.strips[2]] }).strips[0].from).toBeNull();
	});

	it('paints the highlighted number over the selected one, and that over the rest', () => {
		const { strips } = bedLabels({ ...view, selected: one, hovered: two });
		expect(strips.map((strip) => strip.key)).toEqual([three, one, two]);
	});

	it('on a narrow screen leaves only the selected and highlighted numbers', () => {
		const narrow = { ...view, stage: { width: 320, height: 300 }, selected: one };
		const near = ([x, y, z]: readonly number[]) => {
			const [a, b] = project([x, y, z]);
			return [a - 140, b] as const;
		};
		expect(numbers(bedLabels({ ...narrow, project: near }).strips)).toEqual(['1']);
		expect(numbers(bedLabels({ ...narrow, project: near, hovered: three }).strips)).toEqual([
			'1',
			'3'
		]);
		expect(bedLabels({ ...narrow, project: near, selected: null }).strips).toHaveLength(3);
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
