/**
 * @module The bed in three dimensions: coordinates, exaggeration, surface, strip patches and corner
 * heights as plain numbers. The scene's x runs right, y up and z toward the front; one unit is a
 * millimetre of bed.
 */
import type { Point, Rect } from '../../domain/types.ts';
import { heatColour, interpolate, signedHeight, type HeightMap } from './height-map.ts';
import { stackingOrder, type StripGroup, type StripGroups } from './strips.ts';

/** Bed size in mm. */
export interface BedSize {
	bedWidth: number;
	bedDepth: number;
}

/** Where the camera starts: angles in radians, seen from the front and a little to the left. */
export const START_VIEW = { azimuth: -0.35, polar: 0.95 };

/** Height of the full colour as a fraction of the bed. */
const RELIEF = 0.1;
/** Twice the 2D map's minimum, so that a nearly flat bed is not blown up into hills. */
const MIN_RELIEF_SCALE = 0.1;
const NICE = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
/** Longest edge of a triangle in mm. */
const STEP = 6;
/** On a big bed edges grow so that the surface keeps to about this many per side. */
const MOST_STEPS = 100;
/** Drawing gap between two layers in scene units; not to scale. */
const LAYER_GAP = 1.2;
/** Just enough to keep a flat strip from vanishing into the surface. */
const FLUSH = 0.3;
/** Below this difference the bed is called flat. */
const FLAT = 0.02;
/** Heights this close count as equal. */
const SAME = 0.005;
/** Screen px two strip numbers need between their middles. */
const LABEL_WIDTH = 34;
const LABEL_HEIGHT = 22;

/** @returns The scene position of a bed point with a height in mm. */
export const toWorld = (
	{ bedWidth, bedDepth }: BedSize,
	[x, y]: Point,
	height: number,
	factor: number
): [number, number, number] => [x - bedWidth / 2, height * factor, bedDepth / 2 - y];

/**
 * @param scale - Height of full colour in the measured view.
 * @param bed - Bed size.
 * @returns How many times taller heights are drawn: a round number.
 */
export function exaggeration(scale: number, { bedWidth, bedDepth }: BedSize): number {
	const wanted = (RELIEF * Math.min(bedWidth, bedDepth)) / Math.max(scale, MIN_RELIEF_SCALE);
	const decade = 10 ** Math.floor(Math.log10(wanted));
	// The tolerance keeps an exact step from being lost to floating point.
	return NICE.findLast((step) => step * decade <= wanted * 1.001)! * decade;
}

/** Height at a point; past the measured area a strip stays level with its edge. */
function heightAt(map: HeightMap | null, x: number, y: number): number {
	if (!map) return 0;
	const { x0, x1, y0, y1 } = map.grid;
	const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
	return interpolate(map, clamp(x, x0, x1), clamp(y, y0, y1)) ?? 0;
}

const piecesBetween = (from: number, to: number, step = STEP) =>
	Math.max(1, Math.ceil((to - from) / step));

/** Evenly spaced values from `from` to `to`, at most {@link STEP} apart. */
function steps(from: number, to: number, pieces = piecesBetween(from, to)) {
	return Array.from({ length: pieces + 1 }, (_, i) =>
		i === pieces ? to : from + ((to - from) * i) / pieces
	);
}

/** Triangles. */
export interface Triangles {
	/** `x, y, z` per vertex. */
	positions: number[];
	indices: number[];
}

/** A grid of triangles over the lines `xs` and `ys`. */
function sheet(xs: number[], ys: number[], at: (x: number, y: number) => number[]): Triangles {
	const positions = ys.flatMap((y) => xs.flatMap((x) => at(x, y)));
	const indices: number[] = [];
	for (let j = 0; j + 1 < ys.length; j++)
		for (let i = 0; i + 1 < xs.length; i++) {
			const a = j * xs.length + i;
			const c = a + xs.length;
			indices.push(a, a + 1, c + 1, a, c + 1, c);
		}
	return { positions, indices };
}

/** The measured surface. */
export interface Surface extends Triangles {
	/** `r, g, b` from 0 to 1 per vertex. */
	colours: number[];
	/** Polylines along the probed columns and rows. */
	lines: number[][];
	/** The probed points. */
	points: number[];
}

/**
 * @param map - The map the 2D view shows.
 * @param bed - Bed size.
 * @param factor - Height exaggeration.
 * @returns The surface over the measured area and nothing beyond it.
 */
export function surfaceOf(map: HeightMap, bed: BedSize, factor: number): Surface {
	const { x0, x1, y0, y1, columns, rows, points } = map.grid;
	const probedX = steps(x0, x1, columns - 1);
	const probedY = steps(y0, y1, rows - 1);
	const edge = Math.max(STEP, Math.max(x1 - x0, y1 - y0) / MOST_STEPS);
	const fine = (probed: number[]) => [
		probed[0],
		...probed
			.slice(1)
			.flatMap((to, i) => steps(probed[i], to, piecesBetween(probed[i], to, edge)).slice(1))
	];
	const [xs, ys] = [fine(probedX), fine(probedY)];
	const at = (x: number, y: number) => toWorld(bed, [x, y], heightAt(map, x, y), factor);
	const colour = (x: number, y: number) =>
		heatColour(heightAt(map, x, y), map.scale)
			.match(/\d+/g)!
			.map((part) => Number(part) / 255);
	return {
		...sheet(xs, ys, at),
		colours: ys.flatMap((y) => xs.flatMap((x) => colour(x, y))),
		lines: [
			...probedX.map((x) => ys.flatMap((y) => at(x, y))),
			...probedY.map((y) => xs.flatMap((x) => at(x, y)))
		],
		points: points.flatMap(([x, y]) => at(x, y))
	};
}

/** One strip, or stack of layers, draped over the surface. */
export interface StripPatch {
	key: string;
	/** The number as the 2D map writes it. */
	text: string;
	colour: string;
	placed: boolean;
	/** The one to stick on next, where it is to stand out. */
	next: boolean;
	/** Drawing level of each layer: 0 lies flat in the surface. */
	levels: number[];
	/** One sheet and its edge per level. */
	layers: (Triangles & { outline: number[] })[];
	/** Where the number goes. */
	label: [number, number, number];
}

const overlaps = (a: Rect, b: Rect): boolean =>
	a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * Placed strips lie flat on the surface, and so do planned ones when the heights include them. Other planned
 * strips float a drawing gap above, one level per layer, over the earlier ones they cross.
 *
 * @param groups - All strips.
 * @param map - The shown map, `null` before the first measurement.
 * @param bed - Bed size.
 * @param factor - Height exaggeration.
 * @param next - Key of the strip to mark as next, if any.
 * @returns Bottom first.
 */
export function stripPatches(
	groups: StripGroups,
	map: HeightMap | null,
	bed: BedSize,
	factor: number,
	next?: string | null
): StripPatch[] {
	const tops: { group: StripGroup; top: number }[] = [];
	return stackingOrder(groups).map((group) => {
		const { key, rect, colour, placed, items, label } = group;
		const below = Math.max(
			0,
			...tops.filter((other) => overlaps(rect, other.group.rect)).map((other) => other.top)
		);
		const flat = placed || map?.planned;
		const levels = flat ? [0] : items.map((_, i) => below + i + 1);
		if (!flat) tops.push({ group, top: levels.at(-1)! });
		const xs = steps(rect.x0, rect.x1);
		const ys = steps(rect.y0, rect.y1);
		const at = (x: number, y: number, level: number): [number, number, number] => {
			const [wx, wy, wz] = toWorld(bed, [x, y], heightAt(map, x, y), factor);
			return [wx, wy + FLUSH + level * LAYER_GAP, wz];
		};
		return {
			key,
			colour,
			placed,
			next: key === next,
			levels,
			text: items.length > 1 ? `${label} ×${items.length}` : label,
			layers: levels.map((level) => ({
				...sheet(xs, ys, (x, y) => at(x, y, level)),
				outline: [
					...xs.flatMap((x) => at(x, rect.y0, level)),
					...ys.flatMap((y) => at(rect.x1, y, level)),
					...xs.toReversed().flatMap((x) => at(x, rect.y1, level)),
					...ys.toReversed().flatMap((y) => at(rect.x0, y, level))
				]
			})),
			label: at((rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2, levels.at(-1)!)
		};
	});
}

/** Lowest or highest probed spot. */
export interface Spot {
	at: Point;
	value: number;
	/** Where it is in words, such as `front left`. */
	where: string;
}

/** Where the bed is low and high. */
export interface Extremes {
	/** `null` on a flat bed. */
	spots: { low: Spot; high: Spot } | null;
	/** The measured area's corners: front left, front right, back left, back right. */
	corners: Spot[];
	text: string;
}

/** Thirds of the measured area. */
function whereIs({ x0, x1, y0, y1 }: Rect, [x, y]: Point): string {
	const third = (value: number, from: number, to: number) =>
		Math.min(2, Math.floor((3 * (value - from)) / (to - from)));
	const row = ['front', '', 'back'][third(y, y0, y1)];
	const column = ['left', '', 'right'][third(x, x0, x1)];
	if (row && column) return `${row} ${column}`;
	return row || column ? `${row || column} edge` : 'middle';
}

/**
 * @param map - The shown map.
 * @returns Its lowest and highest probed spots.
 */
export function extremesOf({ grid, values }: HeightMap): Extremes {
	/** Every place that shares a height, so that a symmetric bed names them all. */
	const places = (value: number) => {
		const found = grid.points.filter((_, i) => Math.abs(values[i] - value) < SAME);
		const names = [...new Set(found.map((at) => whereIs(grid, at)))];
		return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
	};
	const spot = (value: number): Spot => {
		const at = grid.points[values.indexOf(value)];
		return { at, value, where: whereIs(grid, at) };
	};
	const { columns, rows } = grid;
	const corners = [0, columns - 1, (rows - 1) * columns, rows * columns - 1].map((i) => ({
		at: grid.points[i],
		value: values[i],
		where: whereIs(grid, grid.points[i])
	}));
	const low = spot(Math.min(...values));
	const high = spot(Math.max(...values));
	if (high.value - low.value < FLAT)
		return { spots: null, corners, text: `Flat to within ${FLAT} mm: nothing stands out.` };
	return {
		spots: { low, high },
		corners,
		text: `Lowest: ${places(low.value)} (${signedHeight(low.value)} mm). Highest: ${places(high.value)} (${signedHeight(high.value)} mm).`
	};
}

/** Places around a label, nearest first, in label widths and heights. */
const NEARBY = [-3, -2, -1, 0, 1, 2, 3]
	.flatMap((i) => [-3, -2, -1, 0, 1, 2, 3].map((j) => [i * LABEL_WIDTH, j * LABEL_HEIGHT]))
	.sort(([a, b], [c, d]) => Math.hypot(a, b) - Math.hypot(c, d));

/** How close to the stage's edge the middle of a number may come. */
const EDGE_X = 24;
const EDGE_Y = 12;

/**
 * Moves strip numbers that would cover each other to the nearest free place.
 *
 * @param middles - Where each number wants to be, in screen px.
 * @param fixed - Middles of other labels, which stay where they are.
 * @param stage - Size of the drawing; numbers stay inside it.
 * @returns Where to put them, in the same order.
 */
export function spreadLabels(
	middles: readonly Point[],
	fixed: readonly Point[] = [],
	stage = { width: Infinity, height: Infinity }
): Point[] {
	const taken = [...fixed];
	const inside = stage.width < Infinity;
	const clamp = (value: number, edge: number, size: number) =>
		inside ? Math.min(size - edge, Math.max(edge, value)) : value;
	const keep = ([x, y]: Point): Point => [
		clamp(x, EDGE_X, stage.width),
		clamp(y, EDGE_Y, stage.height)
	];
	const free = ([x, y]: Point) =>
		taken.every(([a, b]) => Math.abs(a - x) >= LABEL_WIDTH || Math.abs(b - y) >= LABEL_HEIGHT);
	for (const middle of middles) {
		const [x, y] = keep(middle);
		const places = NEARBY.map(([i, j]) => keep([x + i, y + j]));
		taken.push(places.find(free) ?? [x, y]);
	}
	return taken.slice(fixed.length);
}

/**
 * @param badges - The strips' numbers where they are on the screen, in paint order.
 * @param at - Pointer position in px.
 * @returns The strip whose number is there, the one on top first.
 */
export const badgeAt = (
	badges: readonly { key: string; at: Point }[],
	[x, y]: Point
): string | undefined =>
	badges.findLast(
		({ at }) => Math.abs(at[0] - x) <= LABEL_WIDTH / 2 && Math.abs(at[1] - y) <= LABEL_HEIGHT / 2
	)?.key;
