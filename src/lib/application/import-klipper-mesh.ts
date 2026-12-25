/** @module Use cases: read the bed mesh Klipper has, or have it probe a new one. */
import { parseMeshText } from '../domain/mesh-text.ts';
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import { klipperMeshes } from './klipper-meshes.ts';
import { requirePrinterReady } from './guards.ts';
import { probingTemperature } from './measure-grid.ts';
import { measurePrepared, type CommandControl } from './prepare.ts';
import type { KlipperBedMesh } from './ports/printer-port.ts';
import { liftNozzle } from './probe-points.ts';
import { recordMesh, usableMatrix, type MeshReading } from './record-mesh.ts';

const CALIBRATE_TIMEOUT_MS = 30 * 60_000;

/**
 * The loaded mesh or a saved profile as text for {@link previewMesh}, with Klipper's heights and
 * positions unchanged. Sends no G-code and records nothing: a mesh does not say how hot the bed was.
 *
 * @param context - Dependencies.
 * @param saved - The saved profile wanted; the loaded mesh without it.
 * @throws {@link NotReadyError} If the printer is not ready.
 * @throws {@link MeasurementError} Without such a mesh of at least 3×3 finite values.
 * @throws {@link MeshFileError} Without usable positions.
 */
export async function readKlipperMeshText(context: AppContext, saved?: string): Promise<string> {
	requirePrinterReady(context);
	const mesh = await context.activity.run(() => readMesh(context));
	let reading: MeshReading;
	// The temperature is not part of the text.
	if (!saved) reading = loadedReading(mesh, 0);
	else {
		const profile = klipperMeshes(context, mesh).find((one) => one.saved === saved);
		if (!profile) throw new MeasurementError(`The saved mesh “${saved}” is gone or unusable`);
		reading = toReading(profile, profile.name, 0);
	}
	const text = meshText(reading);
	parseMeshText(text);
	return text;
}

/** Klipper's own field names, one row of the matrix to a line. */
function meshText({ profile, meshMin, meshMax, matrix }: MeshReading): string {
	const rows = usableMatrix(matrix).map((row) => `\t\t${JSON.stringify(row)}`);
	return `{
\t"profile_name": ${JSON.stringify(profile)},
\t"mesh_min": ${JSON.stringify(meshMin)},
\t"mesh_max": ${JSON.stringify(meshMax)},
\t"probed_matrix": [
${rows.join(',\n')}
\t]
}`;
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
			const reading = loadedReading(await readMesh(context), bedTemperature);
			recordMesh(context, reading, 'probed');
		},
		lift: (settings) => `G90\n${liftNozzle(settings)}`
	});
}

async function readMesh({ printer }: AppContext): Promise<KlipperBedMesh | undefined> {
	const status = await printer.queryObjects({
		bed_mesh: ['profile_name', 'mesh_min', 'mesh_max', 'probed_matrix', 'profiles']
	});
	return status.bed_mesh as KlipperBedMesh | undefined;
}

function loadedReading(mesh: KlipperBedMesh | undefined, bedTemperature: number): MeshReading {
	return toReading(
		{
			meshMin: mesh?.mesh_min as Point,
			meshMax: mesh?.mesh_max as Point,
			matrix: mesh?.probed_matrix as number[][] | undefined
		},
		String(mesh?.profile_name ?? ''),
		bedTemperature
	);
}

const toReading = (
	{ meshMin, meshMax, matrix }: Pick<MeshReading, 'meshMin' | 'meshMax' | 'matrix'>,
	profile: string,
	bedTemperature: number
): MeshReading => ({
	profile,
	meshMin,
	meshMax,
	matrix,
	bedTemperature,
	source: `mesh ${profile}`
});
