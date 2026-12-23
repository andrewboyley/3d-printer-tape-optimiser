/** @module Use case: take the bed mesh Klipper already has instead of probing. */
import { toBedPoint } from '../domain/geometry.ts';
import { latticeGrid } from '../domain/sampling.ts';
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import { requirePrinterReady } from './guards.ts';
import { recordWholeBed } from './record-whole-bed.ts';

const MIN_MESH_SIZE = 3;

interface BedMesh {
	profile_name?: string;
	mesh_min: Point;
	mesh_max: Point;
	probed_matrix?: number[][];
}

/**
 * Records `bed_mesh.probed_matrix` like a probed grid. Mesh coordinates are probe positions, which is
 * where the bed was measured. No motion, so homing is not needed.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} If the printer is not ready.
 * @throws {@link MeasurementError} Without a loaded mesh of at least 3×3 finite values.
 */
export async function importKlipperMesh(context: AppContext): Promise<void> {
	requirePrinterReady(context, 'homing-not-required');
	const mesh = await context.activity.run(async () => {
		const status = await context.printer.queryObjects({
			bed_mesh: ['profile_name', 'mesh_min', 'mesh_max', 'probed_matrix']
		});
		return status.bed_mesh as BedMesh | undefined;
	});
	const matrix = usableMatrix(mesh);
	const { settings } = context.store.state;
	const [x0, y0] = toBedPoint(settings, mesh!.mesh_min);
	const [x1, y1] = toBedPoint(settings, mesh!.mesh_max);
	const rows = matrix.length;
	const columns = matrix[0].length;
	const profile = mesh!.profile_name ?? '';
	context.notices.notify(
		`imported Klipper mesh "${profile}": ${columns}×${rows} points, bed X ${x0}..${x1}, Y ${y0}..${y1}`
	);
	recordWholeBed(context, 'mesh', {
		grid: latticeGrid({ x0, x1, y0, y1 }, columns, rows),
		heights: matrix.flat(),
		bedTemperature: context.printer.status().bedTarget || 0,
		source: `mesh ${profile}`
	});
}

function usableMatrix(mesh: BedMesh | undefined): number[][] {
	const matrix = mesh?.probed_matrix;
	if (!matrix?.length || !matrix[0].length)
		throw new MeasurementError('No bed mesh loaded in Klipper');
	const columns = matrix[0].length;
	if (matrix.length < MIN_MESH_SIZE || columns < MIN_MESH_SIZE)
		throw new MeasurementError('Mesh too small (need at least 3×3)');
	if (matrix.some((row) => row.length !== columns || !row.every(Number.isFinite)))
		throw new MeasurementError('Bed mesh from Klipper is not a full grid of numbers');
	return matrix;
}
