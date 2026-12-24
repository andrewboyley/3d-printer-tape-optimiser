/** @module The height map shown on the bed: which values, interpolation and the colour scale. */
import { flatness, planeResidual } from '../../domain/plane.ts';
import type { Grid } from '../../domain/sampling.ts';
import { effectiveHeights, planeFreedomOf, type SessionState } from '../../domain/session/state.ts';
import type { Rect } from '../../domain/types.ts';

/** What the map can show: as measured, the tape view, or the tape view with only the placed tape. */
export type MapMode = 'measured' | 'placed' | 'planned';

/** Heights on a grid, as drawn. */
export interface HeightMap {
	grid: Grid;
	/** Plane removed, row by row. */
	values: number[];
	what: 'height' | 'predicted';
	/** Whether the heights include the planned strips. */
	planned: boolean;
	/** Height at which the colours saturate. */
	scale: number;
}

const MIN_SCALE = 0.05;
const SAMPLES_PER_SIDE = 7;

/**
 * @param state - Session.
 * @param mode - Chosen view.
 * @returns The map to draw, or `null` without a measurement.
 */
export function heightMapOf(state: SessionState, mode: MapMode): HeightMap | null {
	const latest = state.measurements.at(-1);
	if (!latest) return null;
	const heights = mode === 'measured' ? latest.heights : effectiveHeights(state)!;
	const modelled = mode !== 'measured' && state.placed.some((piece) => piece.pending);
	const predicted = mode === 'planned' ? state.planSummary?.residual : undefined;
	const values =
		predicted ?? Array.from(planeResidual(latest.points, heights, planeFreedomOf(state.settings)));
	const { min, max } = flatness(values);
	return {
		grid: latest,
		values,
		what: predicted || modelled ? 'predicted' : 'height',
		planned: !!predicted,
		scale: Math.max(MIN_SCALE, -min, max)
	};
}

/**
 * @param map - Grid and values.
 * @param x - Bed X.
 * @param y - Bed Y.
 * @returns The bilinearly interpolated height, or `null` outside the grid.
 */
export function interpolate(
	{ grid, values }: Pick<HeightMap, 'grid' | 'values'>,
	x: number,
	y: number
): number | null {
	const { x0, x1, y0, y1, columns, rows } = grid;
	const fx = ((x - x0) / (x1 - x0)) * (columns - 1);
	const fy = ((y - y0) / (y1 - y0)) * (rows - 1);
	if (!(fx >= 0 && fy >= 0 && fx <= columns - 1 && fy <= rows - 1)) return null;
	const i = Math.min(Math.floor(fx), columns - 2);
	const j = Math.min(Math.floor(fy), rows - 2);
	const [a, b] = [fx - i, fy - j];
	const at = (column: number, row: number) => values[row * columns + column];
	return (
		(1 - a) * (1 - b) * at(i, j) +
		a * (1 - b) * at(i + 1, j) +
		(1 - a) * b * at(i, j + 1) +
		a * b * at(i + 1, j + 1)
	);
}

/**
 * @param value - Height.
 * @param scale - Height of full colour.
 * @returns Blue (low) over white to red (high).
 */
export function heatColour(value: number, scale: number): string {
	return `rgb(${heatRgb(value, scale).join()})`;
}

/** @returns {@link heatColour} as red, green and blue from 0 to 255. */
export function heatRgb(value: number, scale: number): [number, number, number] {
	const t = Math.max(-1, Math.min(1, value / scale));
	const fade = Math.round(255 * (1 - Math.abs(t)));
	return t < 0 ? [fade, fade, 255] : [255, fade, fade];
}

/** Statistics of the map under a strip. */
export interface HeightRange {
	average: number;
	low: number;
	high: number;
}

/**
 * @param map - Shown map.
 * @param rect - Area of a strip.
 * @returns Height figures sampled over the measured part of it, or `null` if none is measured.
 */
export function heightUnder(map: HeightMap, rect: Rect): HeightRange | null {
	const found: number[] = [];
	const steps = SAMPLES_PER_SIDE - 1;
	for (let i = 0; i <= steps; i++)
		for (let j = 0; j <= steps; j++) {
			const value = interpolate(
				map,
				rect.x0 + ((rect.x1 - rect.x0) * i) / steps,
				rect.y0 + ((rect.y1 - rect.y0) * j) / steps
			);
			if (value !== null) found.push(value);
		}
	if (!found.length) return null;
	return {
		average: found.reduce((sum, value) => sum + value, 0) / found.length,
		low: Math.min(...found),
		high: Math.max(...found)
	};
}

/** @param value - A height. @returns It with an explicit sign for positive values. */
export const signedHeight = (value: number): string => (value > 0 ? '+' : '') + value.toFixed(3);
