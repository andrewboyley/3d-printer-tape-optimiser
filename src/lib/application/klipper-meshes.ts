/**
 * @module The meshes Klipper has: the loaded one and its saved profiles. Reading them needs no
 * G-code. Klipper loads no profile at startup (Config_Changes.md, 20230201), so after a restart a
 * saved mesh is usually not the loaded one.
 */
import { toBedPoint } from '../domain/geometry.ts';
import type { Point, Rect } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import type { KlipperBedMesh } from './ports/printer-port.ts';
import { usableMatrix } from './record-mesh.ts';

/** One mesh that can be recorded. */
export interface KlipperMesh {
	/** The loaded mesh's profile name, or the saved profile's. */
	name: string;
	/** The saved profile holding it, if any. */
	saved: string | undefined;
	loaded: boolean;
	columns: number;
	rows: number;
	/** In bed mm. */
	area: Rect;
	/** Probe positions in printer coordinates. */
	meshMin: Point;
	meshMax: Point;
	matrix: number[][];
}

/**
 * @param context - Dependencies.
 * @param bedMesh - Klipper's `bed_mesh` object; what the status last reported unless given.
 * @returns What can be recorded.
 */
export function klipperMeshes(
	context: AppContext,
	bedMesh: KlipperBedMesh | undefined = context.printer.status().bedMesh
): KlipperMesh[] {
	const saved = Object.entries(bedMesh?.profiles ?? {}).flatMap(([name, profile]) => {
		const reading = readProfile(profile);
		return reading ? [describe(context, name, name, reading)] : [];
	});
	const [minX, minY] = (bedMesh?.mesh_min ?? []) as number[];
	const [maxX, maxY] = (bedMesh?.mesh_max ?? []) as number[];
	const reading = readProfile({
		points: bedMesh?.probed_matrix,
		mesh_params: { min_x: minX, max_x: maxX, min_y: minY, max_y: maxY }
	});
	if (!reading) return saved;
	const same = saved.find((one) => sameReading(one, reading));
	const name = String(bedMesh?.profile_name ?? '');
	const loaded = describe(context, name, same?.saved, reading);
	return [{ ...loaded, loaded: true }, ...saved.filter((one) => one !== same)];
}

const sameReading = (a: Reading, b: Reading): boolean =>
	JSON.stringify([a.meshMin, a.meshMax, a.matrix]) ===
	JSON.stringify([b.meshMin, b.meshMax, b.matrix]);

function describe(
	{ store }: AppContext,
	name: string,
	saved: string | undefined,
	{ meshMin, meshMax, matrix }: Reading
): KlipperMesh {
	const [x0, y0] = toBedPoint(store.state.settings, meshMin);
	const [x1, y1] = toBedPoint(store.state.settings, meshMax);
	return {
		name,
		saved,
		loaded: false,
		columns: matrix[0].length,
		rows: matrix.length,
		area: { x0, x1, y0, y1 },
		meshMin,
		meshMax,
		matrix
	};
}

/** `undefined` for a profile that cannot be recorded, so that it is not offered. */
function readProfile(profile: unknown): Reading | undefined {
	const { points, mesh_params: params } = (profile ?? {}) as SavedProfile;
	const meshMin = [params?.min_x, params?.min_y] as Point;
	const meshMax = [params?.max_x, params?.max_y] as Point;
	if (![...meshMin, ...meshMax].every(Number.isFinite)) return undefined;
	try {
		return { meshMin, meshMax, matrix: usableMatrix(points as number[][]) };
	} catch {
		return undefined;
	}
}

interface SavedProfile {
	points?: unknown;
	mesh_params?: { min_x: number; max_x: number; min_y: number; max_y: number };
}

type Reading = Pick<KlipperMesh, 'meshMin' | 'meshMax' | 'matrix'>;
