/** @module Placing the bed on the canvas: scale, coordinate conversion, guides and marker hits. */
import { formatPosition } from '../../domain/format.ts';
import type { Point, Rect } from '../../domain/types.ts';

/** Space around the bed for the rulers, in CSS px. */
export const MAP_MARGIN = 34;
const MIN_SCALE = 0.5;
const MIN_MAP_HEIGHT = 340;
const NARROW_WINDOW = 1000;
const NARROW_MAP_HEIGHT = 540;
const GUIDE_MIN_DISTANCE = 0.5;
const MARKER_HIT_RADIUS = 12;
const SCREW_SNAP = 0.5;
const LABEL_SLIDE = 2;
// Room for a ruler number such as 1000, in px.
const LABEL_ROOM = 28;
// Room for the header, stepper and strip panel above the map.
const HEIGHT_USED_ELSEWHERE = 380;

/** How bed mm map to canvas px. */
export interface MapLayout {
	/** Canvas size in CSS px. */
	width: number;
	height: number;
	/** px per mm. */
	scale: number;
	bedWidth: number;
	bedDepth: number;
}

/**
 * @param bed - Bed size.
 * @param available - Width of the map's box.
 * @param viewport - Window size.
 * @returns A layout that fits the box, keeping the steps in view on narrow windows.
 */
export function mapLayout(
	{ bedWidth, bedDepth }: { bedWidth: number; bedDepth: number },
	available: number,
	viewport: { width: number; height: number }
): MapLayout {
	const limit = viewport.width < NARROW_WINDOW ? NARROW_MAP_HEIGHT : Infinity;
	const maxHeight = Math.max(
		MIN_MAP_HEIGHT,
		Math.min(viewport.height - HEIGHT_USED_ELSEWHERE, limit)
	);
	const byHeight = Math.max(MIN_SCALE, (maxHeight - 2 * MAP_MARGIN) / bedDepth);
	// The width is a hard limit, however small a very large bed gets; it is 0 until measured.
	const scale =
		available > 2 * MAP_MARGIN
			? Math.min((available - 2 * MAP_MARGIN) / bedWidth, byHeight)
			: MIN_SCALE;
	return {
		width: Math.floor(bedWidth * scale + 2 * MAP_MARGIN),
		height: Math.floor(bedDepth * scale + 2 * MAP_MARGIN),
		scale,
		bedWidth,
		bedDepth
	};
}

/** @returns How many mm apart the ruler numbers are, so that they do not run into each other. */
export const rulerStep = ({ scale }: MapLayout): number =>
	[50, 100, 200, 500].find((step) => step * scale >= LABEL_ROOM) ?? 1000;

/** @returns The canvas position of a bed point; the front edge is at the bottom. */
export const toCanvas = ({ scale, bedDepth }: MapLayout, [x, y]: Point): Point => [
	MAP_MARGIN + x * scale,
	MAP_MARGIN + (bedDepth - y) * scale
];

/** @returns The bed point under a canvas position. */
export const toBed = ({ scale, bedDepth }: MapLayout, [px, py]: Point): Point => [
	(px - MAP_MARGIN) / scale,
	bedDepth - (py - MAP_MARGIN) / scale
];

/** @returns Whether a bed point is on the plate. */
export const isOnBed = ({ bedWidth, bedDepth }: MapLayout, [x, y]: Point): boolean =>
	x >= 0 && y >= 0 && x <= bedWidth && y <= bedDepth;

/** @returns A rectangle as canvas `[left, top, width, height]`. */
export function canvasRect(layout: MapLayout, rect: Rect): [number, number, number, number] {
	const [left, top] = toCanvas(layout, [rect.x0, rect.y1]);
	return [left, top, (rect.x1 - rect.x0) * layout.scale, (rect.y1 - rect.y0) * layout.scale];
}

/** A dimension line from a bed edge to a strip side, in bed mm. */
export interface Guide {
	from: Point;
	to: Point;
	text: string;
}

/** Length and width along the selected strip's upper and right edges. */
export function stripDimensions({
	x0,
	x1,
	y0,
	y1
}: Rect): (Guide & { dimension: 'length' | 'width' })[] {
	const horizontal = x1 - x0;
	const vertical = y1 - y0;
	return [
		{
			from: [x0, y1],
			to: [x1, y1],
			text: `${formatPosition(horizontal)} mm`,
			dimension: horizontal >= vertical ? 'length' : 'width'
		},
		{
			from: [x1, y0],
			to: [x1, y1],
			text: `${formatPosition(vertical)} mm`,
			dimension: vertical > horizontal ? 'length' : 'width'
		}
	];
}

/**
 * @param rect - The strip in focus.
 * @returns Ruler guides from the LEFT and FRONT edges to its left and front sides.
 */
export function rulerGuides({ x0, x1, y0, y1 }: Rect): Guide[] {
	const [middleX, middleY] = [(x0 + x1) / 2, (y0 + y1) / 2];
	const guides: Guide[] = [];
	if (x0 > GUIDE_MIN_DISTANCE)
		guides.push({ from: [0, middleY], to: [x0, middleY], text: `${formatPosition(x0)} mm` });
	if (y0 > GUIDE_MIN_DISTANCE)
		guides.push({ from: [middleX, 0], to: [middleX, y0], text: `${formatPosition(y0)} mm` });
	return guides;
}

/**
 * @param layout - Map layout.
 * @param markers - Marker positions in bed mm, `null` where there is none.
 * @param at - Canvas position.
 * @returns Index of the topmost marker there, or -1.
 */
export const markerAt = (
	layout: MapLayout,
	markers: readonly (Point | null)[],
	[px, py]: Point
): number =>
	markers.findLastIndex((marker) => {
		if (!marker) return false;
		const [x, y] = toCanvas(layout, marker);
		return Math.hypot(x - px, y - py) <= MARKER_HIT_RADIUS;
	});

/** @returns The bed position of a screw dropped at `point`: on the plate, in 0.5 mm steps. */
export function snapToBed({ bedWidth, bedDepth }: MapLayout, [x, y]: Point): Point {
	const snap = (value: number, max: number) =>
		Math.round(Math.min(max, Math.max(0, value)) / SCREW_SNAP) * SCREW_SNAP;
	return [snap(x, bedWidth), snap(y, bedDepth)];
}

/** A box on the canvas. */
export interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

const intersects = (a: Box, b: Box): boolean =>
	a.left < b.left + b.width &&
	b.left < a.left + a.width &&
	a.top < b.top + b.height &&
	b.top < a.top + a.height;

/**
 * Finds room for a distance label on its guide line: the middle, else the nearest free spot along it.
 *
 * @param from - Start of the line in canvas px.
 * @param to - End of the line.
 * @param size - Label size.
 * @param taken - Boxes that must stay readable.
 * @returns The label's box, or `null` if the whole line is taken.
 */
export function placeGuideLabel(
	[x0, y0]: Point,
	[x1, y1]: Point,
	{ width, height }: Pick<Box, 'width' | 'height'>,
	taken: readonly Box[]
): Box | null {
	const length = Math.hypot(x1 - x0, y1 - y0);
	for (let offset = 0; offset <= length / 2; offset += LABEL_SLIDE)
		for (const along of offset ? [offset, -offset] : [0]) {
			const t = 0.5 + (length ? along / length : 0);
			const box = {
				left: x0 + (x1 - x0) * t - width / 2,
				top: y0 + (y1 - y0) * t - height / 2,
				width,
				height
			};
			if (!taken.some((other) => intersects(box, other))) return box;
		}
	return null;
}
