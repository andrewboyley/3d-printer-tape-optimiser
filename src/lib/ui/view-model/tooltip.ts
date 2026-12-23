/** @module Figures shown when the pointer is over a strip on the map. */
import { formatHeight, formatPosition } from '../../domain/format.ts';
import { heightUnder, signedHeight, type HeightMap } from './height-map.ts';
import { isPending, stripShape, type StripGroup } from './strips.ts';

/** Contents of the tooltip. */
export interface StripTooltip {
	title: string;
	size: string;
	rows: { label: string; value: string }[];
	note: string;
}

/** What the tooltip is computed from besides the strip. */
export interface TooltipContext {
	plannedCount: number;
	map: HeightMap | null;
	rollWidth: number;
	/** Height of one layer. */
	layerHeight: number;
}

/**
 * @param group - Hovered strip.
 * @param context - Shown map and tape.
 * @returns Its size, position and effect.
 */
export function stripTooltip(
	group: StripGroup,
	{ plannedCount, map, rollWidth, layerHeight }: TooltipContext
): StripTooltip {
	const { rect, items, label, placed } = group;
	const layers = items.length;
	const shape = stripShape(rect, rollWidth);
	const under = map && heightUnder(map, rect);
	const rows = [
		{ label: 'left side', value: `${formatPosition(rect.x0)} mm from LEFT` },
		{ label: 'front side', value: `${formatPosition(rect.y0)} mm from FRONT` },
		{ label: 'right / back', value: `${formatPosition(rect.x1)} / ${formatPosition(rect.y1)} mm` }
	];
	if (under)
		rows.push({
			label: `${map.what} here`,
			value: `${signedHeight(under.average)} mm avg (${signedHeight(under.low)} … ${signedHeight(under.high)})`
		});
	const stacked = layers > 1 ? ` (${layers} × ${formatHeight(layerHeight)})` : '';
	rows.push({
		label: 'raises up to',
		value: `about ${formatHeight(layerHeight * layers)} mm${stacked}`
	});
	const title = placed ? `Placed ${label}` : `Strip ${label} of ${plannedCount}`;
	return {
		title: layers > 1 ? `${title} · ${layers} layers` : title,
		size: `${shape.length} × ${shape.width} mm, runs ${shape.direction}${shape.halfWidth ? ' · half width' : ''}`,
		rows,
		note: placed && isPending(group) ? 'not measured yet' : ''
	};
}
