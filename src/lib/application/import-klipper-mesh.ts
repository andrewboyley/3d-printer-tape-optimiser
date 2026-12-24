/** @module Use cases: take the bed mesh Klipper has, or have it probe a new one. */
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import { requirePrinterReady } from './guards.ts';
import { probingTemperature } from './measure-grid.ts';
import { measurePrepared, type CommandControl } from './prepare.ts';
import { liftNozzle } from './probe-points.ts';
import { recordMesh, temperatureBlocker } from './record-mesh.ts';

const CALIBRATE_TIMEOUT_MS = 30 * 60_000;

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
	requirePrinterReady(context);
	const wrong = temperatureBlocker(bedTemperature);
	if (wrong) throw new MeasurementError(wrong);
	const mesh = await context.activity.run(() => readMesh(context));
	record(context, mesh, bedTemperature);
}

/**
 * Prepares the printer, has Klipper run `BED_MESH_CALIBRATE` and records the result. The mesh stays
 * in Klipper's memory only: `SAVE_CONFIG` is never sent.
 *
 * @param context - Dependencies.
 * @param control - Confirmation, abort and progress.
 * @throws As {@link measurePrepared}.
 */
export async function probeKlipperMesh(
	context: AppContext,
	control: CommandControl = {}
): Promise<void> {
	await measurePrepared(context, control, {
		plan: () => {
			if (!context.printer.status().bedMesh)
				throw new MeasurementError('The printer config has no [bed_mesh] section');
		},
		probe: async (_, sequence) => {
			const bedTemperature = probingTemperature(context);
			sequence.progress('Probing Klipper’s mesh…');
			await sequence.send('BED_MESH_CALIBRATE', CALIBRATE_TIMEOUT_MS);
			sequence.checkpoint();
			record(context, await readMesh(context), bedTemperature);
		},
		lift: (settings) => `G90\n${liftNozzle(settings)}`
	});
}

async function readMesh({ printer }: AppContext): Promise<BedMesh | undefined> {
	const status = await printer.queryObjects({
		bed_mesh: ['profile_name', 'mesh_min', 'mesh_max', 'probed_matrix']
	});
	return status.bed_mesh as BedMesh | undefined;
}

function record(context: AppContext, mesh: BedMesh | undefined, bedTemperature: number): void {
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
