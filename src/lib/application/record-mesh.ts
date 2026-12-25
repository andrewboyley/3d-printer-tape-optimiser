/** @module Validating and recording a mesh, whether read from the printer or from text. */
import { isExampleMesh } from '../domain/example-mesh.ts';
import { toBedPoint } from '../domain/geometry.ts';
import { latticeGrid, type Grid } from '../domain/sampling.ts';
import { clockTime } from '../domain/format.ts';
import { haveSamePoints } from '../domain/session/measurements.ts';
import type { SessionState } from '../domain/session/state.ts';
import { LIMITS, limitMessage } from '../domain/settings.ts';
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import { recordWholeBed } from './record-whole-bed.ts';

const MIN_MESH_SIZE = 3;
/** Finer than any probe; only rounding differs below it. */
const SAME_HEIGHT = 1e-6;

/** A probed mesh, front row first: positions in printer coordinates. */
export interface MeshReading {
	profile: string;
	meshMin: Point;
	meshMax: Point;
	matrix: number[][] | undefined;
	bedTemperature: number;
	source: string;
}

/**
 * A mesh does not say how hot the bed was, so the user does.
 *
 * @param bedTemperature - What was entered, if anything; 0 is a cold bed.
 * @returns Why it cannot be recorded, or `''`.
 */
export function temperatureBlocker(bedTemperature: number | undefined): string {
	if (bedTemperature === undefined) return 'say how hot the bed was';
	const limit = LIMITS.measureTemperature;
	const within = bedTemperature >= limit.min && bedTemperature <= limit.max;
	return within ? '' : limitMessage(limit);
}

/**
 * @param state - Session.
 * @returns The temperature to prefill: that of the last real measurement. Never a mesh's 0, which
 * older versions recorded without asking; only a grid (no source) is known to have been cold.
 */
export function suggestedBedTemperature({ measurements }: SessionState): number | undefined {
	const last = measurements.at(-1);
	if (!last || isExampleMesh(last.heights)) return undefined;
	return last.source ? last.bedTemperature || undefined : last.bedTemperature;
}

/**
 * Records a mesh like a probed grid. Mesh coordinates are probe positions, which is where the bed was
 * measured.
 *
 * @param context - Dependencies.
 * @param reading - The mesh and where it came from.
 * @param origin - `'probed'` if the printer has just measured it; `'supplied'` if it was pasted,
 * loaded or opened, and so may be one already recorded.
 * @throws {@link MeasurementError} Without a mesh of at least 3×3 finite values, or if a supplied one
 * has the points, heights and temperature of the latest measurement.
 */
export function recordMesh(
	context: AppContext,
	reading: MeshReading,
	origin: 'probed' | 'supplied'
): void {
	const { grid, heights } = toGrid(context, reading);
	if (origin === 'supplied') requireNewMesh(context, grid, heights, reading.bedTemperature);
	context.notices.notify(
		`imported mesh "${reading.profile}": ${grid.columns}×${grid.rows} points, bed X ${grid.x0}..${grid.x1}, Y ${grid.y0}..${grid.y1}`
	);
	recordWholeBed(context, 'mesh', {
		grid,
		heights,
		bedTemperature: reading.bedTemperature,
		source: reading.source
	});
}

/** Recording a mesh again would count as tape that raised nothing. */
function requireNewMesh(
	context: AppContext,
	grid: Grid,
	heights: number[],
	bedTemperature: number
): void {
	const last = context.store.state.measurements.at(-1);
	const same =
		last?.bedTemperature === bedTemperature &&
		haveSamePoints(last.points, grid.points) &&
		heights.every((height, i) => Math.abs(height - last.heights[i]) < SAME_HEIGHT);
	if (!same) return;
	throw new MeasurementError(
		`Already recorded: this is the mesh measured at ${clockTime(last.takenAt)} (${grid.columns}×${grid.rows}). Run a new one to update it.`
	);
}

function toGrid(context: AppContext, reading: MeshReading) {
	const matrix = usableMatrix(reading.matrix);
	const { settings } = context.store.state;
	const [x0, y0] = toBedPoint(settings, reading.meshMin);
	const [x1, y1] = toBedPoint(settings, reading.meshMax);
	return {
		grid: latticeGrid({ x0, x1, y0, y1 }, matrix[0].length, matrix.length),
		heights: matrix.flat()
	};
}

/**
 * @returns The matrix, if it is at least 3×3 finite numbers.
 * @throws {@link MeasurementError} Otherwise.
 */
export function usableMatrix(matrix: number[][] | undefined): number[][] {
	if (!matrix?.length || !matrix[0].length)
		throw new MeasurementError('No bed mesh loaded in Klipper');
	const columns = matrix[0].length;
	if (matrix.length < MIN_MESH_SIZE || columns < MIN_MESH_SIZE)
		throw new MeasurementError('Mesh too small (need at least 3×3)');
	if (matrix.some((row) => row.length !== columns || !row.every(Number.isFinite)))
		throw new MeasurementError('Bed mesh is not a full grid of numbers');
	return matrix;
}
