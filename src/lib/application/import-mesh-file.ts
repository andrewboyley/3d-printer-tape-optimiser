/** @module Use case: take a bed mesh from a file, with or without a printer. */
import { parseKlipperMesh } from '../domain/klipper-mesh-file.ts';
import type { AppContext } from './context.ts';
import { requireIdle } from './guards.ts';
import { recordMesh } from './record-mesh.ts';

/**
 * @param context - Dependencies.
 * @param text - Content of `printer.cfg` or of Moonraker's `bed_mesh` JSON.
 * @param fileName - Shown as part of the measurement's source.
 * @throws {@link NotReadyError} While busy.
 * @throws {@link MeshFileError} If the text holds no readable mesh; nothing changes.
 * @throws {@link MeasurementError} For a mesh smaller than 3×3.
 */
export function importMeshFile(context: AppContext, text: string, fileName?: string): void {
	requireIdle(context);
	const mesh = parseKlipperMesh(text);
	const { printer } = context;
	recordMesh(context, {
		...mesh,
		bedTemperature: printer.connectionState === 'connected' ? printer.status().bedTarget || 0 : 0,
		source: `mesh ${mesh.profile}${fileName ? ` (file ${fileName})` : ''}`
	});
}
