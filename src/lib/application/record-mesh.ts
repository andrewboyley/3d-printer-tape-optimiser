/** @module Validating and recording a Klipper mesh, whether read from the printer or a file. */
import { toBedPoint } from '../domain/geometry.ts';
import { latticeGrid } from '../domain/sampling.ts';
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import { recordWholeBed } from './record-whole-bed.ts';

const MIN_MESH_SIZE = 3;

/** A mesh as Klipper has it: positions in printer coordinates. */
export interface MeshReading {
	profile: string;
	meshMin: Point;
	meshMax: Point;
	matrix: number[][] | undefined;
	bedTemperature: number;
	source: string;
}

/**
 * Records a mesh like a probed grid. Mesh coordinates are probe positions, which is where the bed was
 * measured.
 *
 * @param context - Dependencies.
 * @param reading - The mesh and where it came from.
 * @throws {@link MeasurementError} Without a mesh of at least 3×3 finite values.
 */
export function recordMesh(context: AppContext, reading: MeshReading): void {
	const matrix = usableMatrix(reading.matrix);
	const { settings } = context.store.state;
	const [x0, y0] = toBedPoint(settings, reading.meshMin);
	const [x1, y1] = toBedPoint(settings, reading.meshMax);
	const rows = matrix.length;
	const columns = matrix[0].length;
	context.notices.notify(
		`imported Klipper mesh "${reading.profile}": ${columns}×${rows} points, bed X ${x0}..${x1}, Y ${y0}..${y1}`
	);
	recordWholeBed(context, 'mesh', {
		grid: latticeGrid({ x0, x1, y0, y1 }, columns, rows),
		heights: matrix.flat(),
		bedTemperature: reading.bedTemperature,
		source: reading.source
	});
}

function usableMatrix(matrix: number[][] | undefined): number[][] {
	if (!matrix?.length || !matrix[0].length)
		throw new MeasurementError('No bed mesh loaded in Klipper');
	const columns = matrix[0].length;
	if (matrix.length < MIN_MESH_SIZE || columns < MIN_MESH_SIZE)
		throw new MeasurementError('Mesh too small (need at least 3×3)');
	if (matrix.some((row) => row.length !== columns || !row.every(Number.isFinite)))
		throw new MeasurementError('Bed mesh from Klipper is not a full grid of numbers');
	return matrix;
}
