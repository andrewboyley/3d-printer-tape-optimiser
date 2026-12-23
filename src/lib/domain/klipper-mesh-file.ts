/**
 * @module Reading a bed mesh out of a file: Klipper's `printer.cfg` (or its SAVE_CONFIG block) or
 * Moonraker's JSON answer about `bed_mesh`.
 */
import { MeshFileError } from './errors.ts';
import type { Point } from './types.ts';

/** A probed mesh in printer coordinates, `matrix[row][column]`, front row first. */
export interface KlipperMesh {
	profile: string;
	meshMin: Point;
	meshMax: Point;
	matrix: number[][];
}

type Fields = Record<string, unknown>;

const ACCEPTED =
	"Upload Klipper's printer.cfg with a saved [bed_mesh <name>] section, or the JSON from " +
	'/printer/objects/query?bed_mesh';

/**
 * @param text - File content.
 * @returns The mesh: from several saved profiles `default`, otherwise the first.
 * @throws {@link MeshFileError} If there is no readable mesh in the text.
 */
export function parseKlipperMesh(text: string): KlipperMesh {
	const content = text.replace(/^\uFEFF/, '').trim();
	return content.startsWith('{') ? fromJson(content) : fromConfig(content);
}

function fromJson(text: string): KlipperMesh {
	let data;
	try {
		data = JSON.parse(text);
	} catch {
		throw new MeshFileError(`The file is not valid JSON. ${ACCEPTED}`);
	}
	const status = data.result?.status ?? data.status;
	const bedMesh = (status ? status.bed_mesh : data) as Fields | undefined;
	const current = bedMesh?.probed_matrix as unknown[][] | undefined;
	if (current?.[0]?.length)
		return mesh(String(bedMesh!.profile_name ?? ''), bedMesh!.mesh_min, bedMesh!.mesh_max, current);
	const [profile, saved] = preferred(Object.entries((bedMesh?.profiles ?? {}) as Fields));
	const { points, mesh_params } = (saved ?? {}) as { points?: unknown; mesh_params?: Fields };
	return fromSaved(profile, points, mesh_params ?? {});
}

function fromConfig(text: string): KlipperMesh {
	const profiles: [string, Record<string, string>][] = [];
	let section: Record<string, string> | null = null;
	let key = '';
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.replace(/^#\*# ?/, '');
		if (!line.trim() || line.trimStart().startsWith('#')) continue;
		if (line.startsWith('[')) {
			const name = line.match(/^\[bed_mesh\s+([^\]]+)\]/)?.[1].trim();
			section = name ? {} : null;
			if (section) profiles.push([name!, section]);
			key = '';
		} else if (section) {
			const entry = line.match(/^(\w+)\s*[=:](.*)$/);
			if (entry) section[(key = entry[1])] = entry[2].trim();
			else if (key && /^\s/.test(line)) section[key] += `\n${line.trim()}`;
		}
	}
	const [profile, saved] = preferred(profiles);
	const points = saved?.points
		?.split('\n')
		.filter(Boolean)
		.map((row) => row.split(',').map(toNumber));
	return fromSaved(profile, points, saved ?? {});
}

const preferred = <T>(profiles: [string, T][]): [string, T | undefined] =>
	profiles.find(([name]) => name === 'default') ?? profiles[0] ?? ['', undefined];

const toNumber = (value: unknown): number =>
	typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;

/** A saved profile: the same data in `printer.cfg` and in Moonraker's `profiles`. */
function fromSaved(profile: string, points: unknown, params: Fields): KlipperMesh {
	if (!Array.isArray(points) || !points.length)
		throw new MeshFileError(`No bed mesh found. ${ACCEPTED}`);
	const { min_x, max_x, min_y, max_y, x_count, y_count } = params;
	const [columns, rows] = [toNumber(x_count), toNumber(y_count)];
	if (points.length !== rows || points.some((row) => !Array.isArray(row) || row.length !== columns))
		throw new MeshFileError(
			`Bed mesh "${profile}" does not have the ${x_count}×${y_count} points it declares`
		);
	return mesh(profile, [min_x, min_y], [max_x, max_y], points);
}

function mesh(profile: string, min: unknown, max: unknown, matrix: unknown[]): KlipperMesh {
	const point = (value: unknown): Point =>
		Array.isArray(value) ? [toNumber(value[0]), toNumber(value[1])] : [NaN, NaN];
	const [meshMin, meshMax] = [point(min), point(max)];
	if (!(meshMax[0] > meshMin[0] && meshMax[1] > meshMin[1]))
		throw new MeshFileError(`Bed mesh "${profile}" has no usable minimum and maximum positions`);
	if (!matrix.every((row) => Array.isArray(row) && row.every(Number.isFinite)))
		throw new MeshFileError(`Bed mesh "${profile}" is not a full grid of numbers`);
	return { profile, meshMin, meshMax, matrix: matrix as number[][] };
}
