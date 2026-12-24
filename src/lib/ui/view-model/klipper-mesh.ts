/** @module What is said about a mesh before and after it is recorded. */
import type { KlipperMesh } from '../../application/klipper-meshes.ts';
import type { Measurement } from '../../domain/session/state.ts';
import type { Rect } from '../../domain/types.ts';
import { clockTime } from '../../domain/format.ts';

type Described = Omit<KlipperMesh, 'meshMin' | 'meshMax' | 'matrix'>;

/**
 * Below this share of what the probe can reach, a mesh was most likely probed around one print
 * (`BED_MESH_CALIBRATE ADAPTIVE=1`). A mesh of the whole bed, with the usual margins of
 * `mesh_min`/`mesh_max`, covers well over it.
 */
const WHOLE_BED_SHARE = 0.6;

const area = ({ x0, x1, y0, y1 }: Rect): string => `bed X ${x0} to ${x1}, Y ${y0} to ${y1} mm`;

/** @returns Which mesh it is: whether saved or loaded, name, points and area. */
export function meshDescription(mesh: Described): string {
	const kind = mesh.loaded ? 'Loaded' : 'Saved';
	const age = mesh.loaded ? '' : ' Saved earlier, so it may be old: Klipper stores no date.';
	return `${kind} mesh “${mesh.name}”, ${mesh.columns}×${mesh.rows} points, ${area(mesh.area)}.${age}`;
}

/** @returns A warning for a mesh that covers much less than the probe reaches, or `''`. */
export function coverageWarning({ area: mesh }: Described, reach: Rect): string {
	const overlap = (from: number, to: number) => Math.max(0, to - from);
	const covered =
		overlap(Math.max(mesh.x0, reach.x0), Math.min(mesh.x1, reach.x1)) *
		overlap(Math.max(mesh.y0, reach.y0), Math.min(mesh.y1, reach.y1));
	const whole = overlap(reach.x0, reach.x1) * overlap(reach.y0, reach.y1);
	return covered < WHOLE_BED_SHARE * whole
		? 'It covers only part of what the probe can reach, like an adaptive mesh made for a print. Elsewhere the app cannot predict or check how flat the bed ends up.'
		: '';
}

/** @returns What the latest import recorded. */
export function recordedText(measurement: Measurement): string {
	const { source, columns, rows, takenAt } = measurement;
	return `Recorded ${source}: ${columns}×${rows} points, ${area(measurement)}, at ${clockTime(takenAt)}.`;
}
