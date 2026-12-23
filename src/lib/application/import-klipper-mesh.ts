/** @module Use case: take the bed mesh Klipper already has instead of probing. */
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { requirePrinterReady } from './guards.ts';
import { recordMesh } from './record-mesh.ts';

interface BedMesh {
	profile_name?: string;
	mesh_min: Point;
	mesh_max: Point;
	probed_matrix?: number[][];
}

/**
 * Records `bed_mesh.probed_matrix` like a probed grid. No motion, so homing is not needed.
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
	const profile = mesh?.profile_name ?? '';
	recordMesh(context, {
		profile,
		meshMin: mesh?.mesh_min as Point,
		meshMax: mesh?.mesh_max as Point,
		matrix: mesh?.probed_matrix,
		bedTemperature: context.printer.status().bedTarget || 0,
		source: `mesh ${profile}`
	});
}
