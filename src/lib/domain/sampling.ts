/** @module Where to probe: the whole-bed grid. */
import { roundToTenth } from './format.ts';
import type { Point, Rect } from './types.ts';

/** A regular grid of `columns × rows` points spanning a rectangle, row by row from the front. */
export interface Grid extends Rect {
	points: Point[];
	columns: number;
	rows: number;
}

/** User choices for the grid. A `toX`/`toY` of 0 means "as far as the probe reaches". */
export interface GridRequest {
	gridFromX: number;
	gridToX: number;
	gridFromY: number;
	gridToY: number;
	gridColumns: number;
	gridRows: number;
}

const MIN_POINTS_PER_AXIS = 2;

/**
 * @param bounds - Area spanned.
 * @param columns - Points along X, at least 2.
 * @param rows - Points along Y, at least 2.
 * @returns The grid with positions rounded to 0.1 mm.
 */
export function latticeGrid(bounds: Rect, columns: number, rows: number): Grid {
	const { x0, x1, y0, y1 } = bounds;
	const points: Point[] = [];
	for (let row = 0; row < rows; row++)
		for (let column = 0; column < columns; column++)
			points.push([
				roundToTenth(x0 + ((x1 - x0) * column) / (columns - 1)),
				roundToTenth(y0 + ((y1 - y0) * row) / (rows - 1))
			]);
	return { points, columns, rows, x0, x1, y0, y1 };
}

/**
 * @param request - The user's grid settings.
 * @param reach - What the probe can reach; the grid is clipped to it.
 * @returns The grid to probe.
 */
export function measurementGrid(request: GridRequest, reach: Rect): Grid {
	const count = (wanted: number) => Math.max(MIN_POINTS_PER_AXIS, Math.round(wanted) || 0);
	return latticeGrid(
		{
			x0: Math.max(request.gridFromX, reach.x0),
			x1: Math.min(request.gridToX || Infinity, reach.x1),
			y0: Math.max(request.gridFromY, reach.y0),
			y1: Math.min(request.gridToY || Infinity, reach.y1)
		},
		count(request.gridColumns),
		count(request.gridRows)
	);
}
