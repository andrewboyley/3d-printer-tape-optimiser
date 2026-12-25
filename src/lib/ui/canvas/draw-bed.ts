/** @module Paints the bed map: heat map, rulers, strips and screw markers. */
import type { Point, Rect } from '../../domain/types.ts';
import { heatRgb, interpolate, type HeightMap } from '../view-model/height-map.ts';
import {
	canvasRect,
	MAP_MARGIN,
	placeGuideLabel,
	rulerGuides,
	rulerStep,
	stripDimensions,
	toCanvas,
	type Box,
	type MapLayout
} from '../view-model/map-geometry.ts';
import {
	paintOrder,
	stackingOrder,
	stripLook,
	type StripGroup,
	type StripGroups,
	type StripLook
} from '../view-model/strips.ts';

/** Everything on the map. */
export interface BedScene {
	layout: MapLayout;
	/** Key of the strip to mark as next, if any. */
	next: string | null;
	map: HeightMap | null;
	reach: Rect;
	groups: StripGroups;
	selected: string | null;
	hovered: string | null;
	/** Screw positions, `null` for rows without numbers. */
	markers: (Point | null)[];
	/** Index of the screw to leave alone, -1 while none is chosen. */
	reference: number;
}

const CELL = 2;
const PLACED_DASH = [6, 3];
const FONT = 'system-ui,sans-serif';
const LABEL_HEIGHT = 22;

/** Where the labels went, in canvas px; a canvas cannot be queried for them. */
export interface PaintedLabels {
	/** In paint order: the last one is on top. */
	strips: (Box & { key: string })[];
	guides: (Box & { text: string })[];
}

/**
 * @param context - Canvas sized to the layout.
 * @param scene - What to paint.
 * @returns The boxes of the strip numbers and ruler distances.
 */
export function drawBed(context: CanvasRenderingContext2D, scene: BedScene): PaintedLabels {
	drawHeatMap(context, scene);
	drawFrame(context, scene);
	const strips = drawStrips(context, scene);
	const labels = { strips, guides: drawGuides(context, scene, strips) };
	drawDimensions(context, scene);
	drawMarkers(context, scene);
	return labels;
}

/** Draw dimension lines just inside the selected strip, with readable labels beside them. */
function drawDimensions(context: CanvasRenderingContext2D, scene: BedScene): void {
	const selected = scene.groups.all.find((group) => group.key === scene.selected);
	if (!selected) return;
	context.save();
	context.font = `bold 12px ${FONT}`;
	context.textAlign = 'center';
	context.lineWidth = 2;
	context.strokeStyle = '#fff';
	const lines = stripDimensions(selected.rect);
	for (const [index, line] of lines.entries()) {
		const [x0, y0] = toCanvas(scene.layout, line.from);
		const [x1, y1] = toCanvas(scene.layout, line.to);
		const dx = index === 1 ? -5 : 0;
		const dy = index === 0 ? 5 : 0;
		context.beginPath();
		context.moveTo(x0 + dx, y0 + dy);
		context.lineTo(x1 + dx, y1 + dy);
		context.moveTo(x0 + dx - (index ? 4 : 0), y0 + dy - (index ? 0 : 4));
		context.lineTo(x0 + dx + (index ? 4 : 0), y0 + dy + (index ? 0 : 4));
		context.moveTo(x1 + dx - (index ? 4 : 0), y1 + dy - (index ? 0 : 4));
		context.lineTo(x1 + dx + (index ? 4 : 0), y1 + dy + (index ? 0 : 4));
		context.stroke();
		context.strokeStyle = '#000';
		context.lineWidth = 1;
		context.stroke();
		const text = `${line.dimension} ${line.text}`;
		const width = context.measureText(text).width + 8;
		const x = Math.max(
			width / 2,
			Math.min(scene.layout.width - width / 2, (x0 + x1) / 2 + (index ? -8 : 0))
		);
		const y = Math.max(8, Math.min(scene.layout.height - 8, (y0 + y1) / 2 + (index ? -28 : -10)));
		context.fillStyle = '#fff';
		context.fillRect(x - width / 2, y - 8, width, 16);
		context.fillStyle = '#000';
		context.fillText(text, x, y + 4);
		context.strokeStyle = '#fff';
		context.lineWidth = 2;
	}
	context.restore();
}

function drawHeatMap(context: CanvasRenderingContext2D, { layout, map }: BedScene): void {
	if (!map) return;
	drawColours(context, layout, map);
	context.fillStyle = '#000';
	for (const point of map.grid.points) {
		const [x, y] = toCanvas(layout, point);
		context.fillRect(x - 1, y - 1, 2, 2);
	}
}

/** One pixel per cell, scaled up: thousands of fills would hold up every click. */
function drawColours(context: CanvasRenderingContext2D, layout: MapLayout, map: HeightMap): void {
	// Never finer than 2 screen px, or a big bed takes seconds to paint.
	const cell = Math.max(CELL, Math.ceil(CELL / layout.scale));
	const columns = Math.ceil(layout.bedWidth / cell);
	const rows = Math.ceil(layout.bedDepth / cell);
	const image = new ImageData(columns, rows);
	for (let row = 0; row < rows; row++)
		for (let column = 0; column < columns; column++) {
			const value = interpolate(map, (column + 0.5) * cell, (row + 0.5) * cell);
			if (value === null) continue;
			const at = ((rows - 1 - row) * columns + column) * 4;
			image.data.set([...heatRgb(value, map.scale), 255], at);
		}
	const layer = Object.assign(document.createElement('canvas'), { width: columns, height: rows });
	layer.getContext('2d')!.putImageData(image, 0, 0);
	const [left, top] = toCanvas(layout, [0, rows * cell]);
	context.imageSmoothingEnabled = false;
	context.drawImage(layer, left, top, columns * cell * layout.scale, rows * cell * layout.scale);
	context.imageSmoothingEnabled = true;
}

function drawFrame(context: CanvasRenderingContext2D, scene: BedScene): void {
	drawOutlines(context, scene);
	context.fillStyle = '#000';
	context.font = `11px ${FONT}`;
	drawFrontRuler(context, scene.layout);
	drawLeftRuler(context, scene.layout);
	drawCaption(context, scene.layout);
}

function drawOutlines(context: CanvasRenderingContext2D, { layout, reach }: BedScene): void {
	const { bedWidth, bedDepth } = layout;
	context.strokeStyle = '#000';
	context.lineWidth = 2;
	context.strokeRect(...canvasRect(layout, { x0: 0, x1: bedWidth, y0: 0, y1: bedDepth }));
	context.setLineDash([6, 4]);
	context.lineWidth = 1;
	context.strokeStyle = '#666';
	context.strokeRect(...canvasRect(layout, reach));
	context.setLineDash([]);
}

const tickLength = (value: number) => (value % 50 ? 3 : 7);

function drawFrontRuler(context: CanvasRenderingContext2D, layout: MapLayout): void {
	for (let x = 0; x <= layout.bedWidth; x += 10) {
		const [px, py] = toCanvas(layout, [x, 0]);
		context.fillRect(px, py, 1, tickLength(x));
		if (x % rulerStep(layout) === 0) context.fillText(String(x), px - 6, py + 18);
	}
}

function drawLeftRuler(context: CanvasRenderingContext2D, layout: MapLayout): void {
	for (let y = 0; y <= layout.bedDepth; y += 10) {
		const [px, py] = toCanvas(layout, [0, y]);
		context.fillRect(px - tickLength(y), py, tickLength(y), 1);
		if (y % rulerStep(layout) === 0) context.fillText(String(y), 4, py + 4);
	}
}

function drawCaption(context: CanvasRenderingContext2D, { width, height }: MapLayout): void {
	context.textAlign = 'center';
	const long = 'FRONT (you) · mm from the LEFT and FRONT edges';
	const text = context.measureText(long).width > width ? 'FRONT (you)' : long;
	context.fillText(text, Math.max(width / 2, MAP_MARGIN), height - 3);
	context.textAlign = 'left';
}
function drawStrips(context: CanvasRenderingContext2D, scene: BedScene): PaintedLabels['strips'] {
	const { groups, selected, hovered } = scene;
	const order = stackingOrder(groups);
	const chosen = order.find((group) => group.key === selected);
	const pointed = order.find((group) => group.key === hovered);
	const looks = new Map(
		order.map((group) => [group, stripLook(group, { selected, hovered, next: scene.next })])
	);
	// The selected strip last, over the faded others.
	for (const group of order)
		if (group !== chosen) drawStrip(context, scene, group, looks.get(group)!);
	if (chosen) {
		drawStrip(context, scene, chosen, looks.get(chosen)!);
		context.lineWidth = 3;
		context.strokeStyle = '#000';
		const [x, y, w, h] = canvasRect(scene.layout, chosen.rect);
		context.strokeRect(x - 2, y - 2, w + 4, h + 4);
	}
	context.globalAlpha = 1;
	// Again over the strips above it.
	if (pointed) outline(context, scene, pointed, looks.get(pointed)!, 4);
	// Numbers last, so that rectangles never hide them.
	const boxes = paintOrder(order, selected, hovered).map((group) => {
		const look = looks.get(group)!;
		context.globalAlpha = look.opacity;
		return { key: group.key, ...drawLabel(context, scene, group, look) };
	});
	context.globalAlpha = 1;
	return boxes;
}

function drawStrip(
	context: CanvasRenderingContext2D,
	scene: BedScene,
	group: StripGroup,
	look: StripLook
): void {
	context.globalAlpha = look.fill;
	context.fillStyle = group.colour;
	context.fillRect(...canvasRect(scene.layout, group.rect));
	context.globalAlpha = look.opacity;
	outline(context, scene, group, look, look.marked ? 4 : 2.5, look.marked ? '#000' : group.colour);
}

function outline(
	context: CanvasRenderingContext2D,
	{ layout }: BedScene,
	{ rect }: StripGroup,
	{ dashed }: StripLook,
	lineWidth: number,
	colour = '#000'
): void {
	const [x, y, w, h] = canvasRect(layout, rect);
	context.lineWidth = lineWidth;
	context.strokeStyle = colour;
	context.setLineDash(dashed ? PLACED_DASH : []);
	context.strokeRect(x + 1, y + 1, w - 2, h - 2);
	context.setLineDash([]);
}

/** Where a strip's number sits: a pill in the middle of the strip. */
function labelBox(
	context: CanvasRenderingContext2D,
	{ layout }: BedScene,
	{ rect }: StripGroup,
	{ text }: StripLook
): Box {
	const [x, y, w, h] = canvasRect(layout, rect);
	context.font = `bold 13px ${FONT}`;
	const width = Math.max(LABEL_HEIGHT, context.measureText(text).width + 10);
	return {
		left: x + w / 2 - width / 2,
		top: y + h / 2 - LABEL_HEIGHT / 2,
		width,
		height: LABEL_HEIGHT
	};
}

function drawLabel(
	context: CanvasRenderingContext2D,
	scene: BedScene,
	group: StripGroup,
	look: StripLook
): Box {
	const box = labelBox(context, scene, group, look);
	const { left, top, width, height } = box;
	const { placed, colour } = group;
	context.fillStyle = placed ? '#fff' : colour;
	context.strokeStyle = placed ? colour : '#fff';
	context.lineWidth = 2;
	context.beginPath();
	context.roundRect(left, top, width, height, height / 2);
	context.fill();
	context.stroke();
	context.fillStyle = placed ? '#264' : '#fff';
	context.textAlign = 'center';
	context.fillText(look.text, left + width / 2, top + height / 2 + 5);
	context.textAlign = 'left';
	return box;
}

/**
 * How far the focused strip's left and front sides are from the bed's LEFT and FRONT edges. A distance
 * that would cover a strip number is left out; the strip panel shows it.
 */
function drawGuides(
	context: CanvasRenderingContext2D,
	scene: BedScene,
	strips: readonly Box[]
): PaintedLabels['guides'] {
	const guides: PaintedLabels['guides'] = [];
	const key = scene.hovered ?? scene.selected;
	const focus = scene.groups.all.find((group) => group.key === key);
	if (!focus) return guides;
	const taken = [...strips];
	context.strokeStyle = '#000';
	context.lineWidth = 1.5;
	context.setLineDash([4, 3]);
	context.font = `bold 12px ${FONT}`;
	context.textAlign = 'center';
	for (const guide of rulerGuides(focus.rect)) {
		const box = drawGuide(context, scene.layout, guide, taken);
		if (!box) continue;
		taken.push(box);
		guides.push({ ...box, text: guide.text });
	}
	context.textAlign = 'left';
	context.setLineDash([]);
	return guides;
}

/** @returns Where the distance was written, or nothing if it had no free place. */
function drawGuide(
	context: CanvasRenderingContext2D,
	layout: MapLayout,
	{ from, to, text }: ReturnType<typeof rulerGuides>[number],
	taken: Box[]
) {
	const start = toCanvas(layout, from);
	const end = toCanvas(layout, to);
	context.beginPath();
	context.moveTo(...start);
	context.lineTo(...end);
	context.stroke();
	const size = { width: context.measureText(text).width + 6, height: 16 };
	const box = placeGuideLabel(start, end, size, taken);
	if (!box) return null;
	context.fillStyle = '#fff';
	context.fillRect(box.left, box.top, box.width, box.height);
	context.fillStyle = '#000';
	context.fillText(text, box.left + box.width / 2, box.top + 12);
	return box;
}

function drawMarkers(
	context: CanvasRenderingContext2D,
	{ layout, markers, reference }: BedScene
): void {
	context.font = `bold 11px ${FONT}`;
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	markers.forEach((marker, i) => {
		if (!marker) return;
		const [x, y] = toCanvas(layout, marker);
		context.beginPath();
		context.arc(x, y, i === reference ? 11 : 9, 0, 2 * Math.PI);
		context.fillStyle = i === reference ? '#ffc400' : '#fff';
		context.fill();
		context.lineWidth = 2;
		context.strokeStyle = '#000';
		context.stroke();
		context.fillStyle = '#000';
		context.fillText(String(i + 1), x, y + 0.5);
		if (i === reference) context.fillText('★', x + 12, y - 11);
	});
	context.textAlign = 'left';
	context.textBaseline = 'alphabetic';
}
