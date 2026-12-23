/** @module Use case: take the bed mesh Klipper already has instead of probing. */
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import { requirePrinterReady } from './guards.ts';
import { recordMesh, temperatureBlocker } from './record-mesh.ts';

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
 * @param bedTemperature - How hot the bed was when Klipper probed it, which Klipper does not keep.
 * @throws {@link NotReadyError} If the printer is not ready.
 * @throws {@link MeasurementError} For an impossible temperature, or without a loaded mesh of at
 * least 3×3 finite values.
 */
export async function importKlipperMesh(
	context: AppContext,
	bedTemperature: number
): Promise<void> {
	requirePrinterReady(context, 'homing-not-required');
	const wrong = temperatureBlocker(bedTemperature);
	if (wrong) throw new MeasurementError(wrong);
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
		bedTemperature,
		source: `mesh ${profile}`
	});
}
