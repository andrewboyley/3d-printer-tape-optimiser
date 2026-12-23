/**
 * @module Reading a bed mesh out of pasted text or a file, whichever firmware wrote it. Every format
 * comes out the same way: front row first, left column first, mm, positive = bed higher (closer to
 * the nozzle), which is how Klipper, Marlin, Prusa and RepRapFirmware all report it.
 */
import { MeshFileError } from './errors.ts';
import type { Point } from './types.ts';

/** A mesh as read, `matrix[row][column]`: row 0 is the front (lowest Y), column 0 the left. */
export interface ParsedMesh {
	/** What the text was recognised as. */
	format: string;
	profile?: string;
	matrix: number[][];
	/** Printer coordinates of the first and last points, if the text says. */
	meshMin?: Point;
	meshMax?: Point;
	/** Where the firmware always probes, to prefill what the text does not say. */
	suggestedArea?: { meshMin: Point; meshMax: Point };
	/** The text does not say whether its first row is the front one; `matrix` is as written. */
	rowOrderUnknown?: boolean;
}

type Fields = Record<string, unknown>;

const ACCEPTED =
	'Paste a bed mesh from Klipper (BED_MESH_OUTPUT, printer.cfg or Moonraker JSON), Marlin ' +
	'(G29 T or M420 V), Prusa (G81), RepRapFirmware (heightmap.csv) or a plain grid of heights in mm';

/** Larger numbers in an unlabelled table are positions or indices, not heights. */
const MAX_PLAIN_HEIGHT = 10;

/** MK3 family: `mbl.get_x/get_y` of the first and last of the 7×7 points. */
// https://github.com/prusa3d/Prusa-Firmware/blob/MK3/Firmware/mesh_bed_calibration.h
const PRUSA_MK3_AREA = { meshMin: [24, 6] as Point, meshMax: [228, 210] as Point };

const MISSING = /^(\.|nan|=+)$/i;
const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

/**
 * @param text - Pasted text or file content.
 * @returns The mesh and what it was recognised as.
 * @throws {@link MeshFileError} If there is no complete, readable mesh in the text.
 */
export function parseMeshText(text: string): ParsedMesh {
	const content = text.replace(/^\uFEFF/, '').trim();
	if (content.startsWith('{')) return fromJson(content);
	if (/^(#\*#)? ?\[bed_mesh/m.test(content)) return fromConfig(content);
	// Drop what terminals put in front: timestamps, OctoPrint's "Recv:", Klipper's "//", "echo:".
	const lines = content.split(/\r?\n/).map((line) =>
		line
			.replace(/^\s*\d{1,2}:\d\d(:\d\d)?(\.\d+)?\s+/, '')
			.replace(/^\s*(Recv:|<<<)/, '')
			.replace(/^\s*(\/\/|echo:)/, '')
			.trim()
	);
	const has = (pattern: RegExp) => lines.some((line) => pattern.test(line));
	if (has(/^(axis0,axis1,|xmin,xmax,)/) || has(/^RepRapFirmware height map/)) return fromRrf(lines);
	if (has(/^Bed Topography Report/)) return fromUbl(lines);
	if (has(/^Bilinear Leveling Grid:/)) return fromMarlin(lines, /^Bilinear Leveling Grid:/);
	if (has(/^Mesh Leveling Probed Z positions:/)) return fromKlipperProbed(lines);
	if (has(/^Measured points:/)) return fromMeasuredPoints(lines);
	return fromPlainGrid(lines);
}

const tokens = (line: string): string[] => line.split(/[\s,;]+/).filter(Boolean);
const isValue = (token: string) => NUMBER.test(token) || MISSING.test(token);
const toHeight = (token: string) => (NUMBER.test(token) ? Number(token) : NaN);
const isIndexHeader = (parts: string[]) =>
	parts.length > 1 && parts.every((part, i) => part === String(i));

/** The unbroken run of numeric lines after `header`. */
function rowsAfter(lines: string[], header: RegExp): string[][] {
	const rows: string[][] = [];
	for (const line of lines.slice(lines.findIndex((l) => header.test(l)) + 1)) {
		const parts = tokens(line);
		if (parts.length && parts.every(isValue)) rows.push(parts);
		else if (rows.length) break;
	}
	return rows;
}

/** Orders rows labelled with their Y index, front (0) first. */
function byIndex(rows: [number, string[]][]): string[][] {
	rows.sort(([a], [b]) => a - b);
	if (rows.some(([index], i) => index !== i))
		throw new MeshFileError('Some rows of the mesh are missing or repeated: copy the whole table');
	return rows.map(([, values]) => values);
}

function complete(format: string, rows: string[][], declared?: number[]): ParsedMesh {
	const columns = rows[0]?.length ?? 0;
	if (!columns) throw new MeshFileError(`No bed mesh found. ${ACCEPTED}`);
	if (
		rows.some((row) => row.length !== columns) ||
		(declared && (declared[0] !== columns || declared[1] !== rows.length))
	)
		throw new MeshFileError(`${format}: the table is incomplete or uneven, copy all of it`);
	const matrix = rows.map((row) => row.map(toHeight));
	const missing = matrix.flat().filter(Number.isNaN).length;
	if (missing)
		throw new MeshFileError(
			`${format}: ${missing} points were not probed; the planner needs a full grid of numbers`
		);
	return { format, matrix };
}

const declaredSize = (lines: string[], pattern: RegExp): number[] | undefined =>
	lines
		.map((line) => line.match(pattern))
		.find(Boolean)
		?.slice(1)
		.map(Number);

// print_2d_array: a column index header, then one line per Y index, Y 0 (front) first.
// https://github.com/MarlinFirmware/Marlin/blob/bugfix-2.1.x/Marlin/src/feature/bedlevel/bedlevel.cpp
function fromMarlin(lines: string[], header: RegExp, format = 'Marlin bilinear grid'): ParsedMesh {
	const [columns, ...rows] = rowsAfter(lines, header);
	if (!columns || !isIndexHeader(columns))
		throw new MeshFileError(`${format}: the line of column numbers is missing, copy all of it`);
	const mesh = complete(
		format,
		byIndex(rows.map(([index, ...values]) => [Number(index), values])),
		declaredSize(lines, /^(?:Num X,Y: )?(\d+)[x,](\d+)(?: mesh\b|$)/)
	);
	if (mesh.matrix[0].length !== columns.length)
		throw new MeshFileError(`${format}: the table is incomplete or uneven, copy all of it`);
	return mesh;
}

// Three firmwares print "Measured points:".
function fromMeasuredPoints(lines: string[]): ParsedMesh {
	const header = /^Measured points:/;
	const first = rowsAfter(lines, header)[0];
	// Marlin mesh bed leveling numbers its columns and rows:
	// https://github.com/MarlinFirmware/Marlin/blob/bugfix-2.1.x/Marlin/src/feature/bedlevel/mbl/mesh_bed_leveling.cpp
	if (first && isIndexHeader(first)) return fromMarlin(lines, header, 'Marlin mesh bed leveling');
	const rows = rowsAfter(lines, header).reverse();
	// The interpolated mesh of BED_MESH_OUTPUT, back row first:
	// https://github.com/Klipper3d/klipper/blob/master/klippy/extras/bed_mesh.py (print_mesh)
	const klipper = declaredSize(lines, /^Mesh X,Y: (\d+),(\d+)/);
	if (klipper) return complete('Klipper interpolated mesh', rows, klipper);
	// Prusa G81, back row first. Without both its lines this could be a cut-off Marlin table:
	// https://github.com/prusa3d/Prusa-Firmware/blob/MK3/Firmware/mesh_bed_leveling.cpp
	const size = declaredSize(lines, /^Num X,Y: (\d+),(\d+)/);
	if (!size || !lines.some((line) => line.startsWith('Z search height')))
		throw new MeshFileError(
			'Copy the whole answer, including the lines above "Measured points:" and the column numbers'
		);
	const mesh = complete('Prusa G81 mesh', rows, size);
	if (size[0] === 7 && size[1] === 7) mesh.suggestedArea = PRUSA_MK3_AREA;
	return mesh;
}

// BED_MESH_OUTPUT prints probed_matrix in its own order, front row first.
// https://github.com/Klipper3d/klipper/blob/master/klippy/extras/bed_mesh.py (print_probed_matrix)
const fromKlipperProbed = (lines: string[]): ParsedMesh =>
	complete('Klipper probed points', rowsAfter(lines, /^Mesh Leveling Probed Z positions:/));

// Unified bed leveling: rows back to front, labelled "j |", mesh corners as "(x,y)"; T1 prints CSV.
// https://github.com/MarlinFirmware/Marlin/blob/bugfix-2.1.x/Marlin/src/feature/bedlevel/ubl/ubl.cpp
function fromUbl(lines: string[]): ParsedMesh {
	const format = 'Marlin UBL report';
	if (lines.some((line) => /^Bed Topography Report for CSV/.test(line)))
		return complete(format, rowsAfter(lines, /^Bed Topography Report/).reverse());
	const rows: [number, string[]][] = [];
	for (const line of lines) {
		const row = line.match(/^(\d+)\s*\|(.*)$/);
		const values = row && tokens(row[2].replace(/[[\]]/g, ' '));
		if (values?.length) rows.push([Number(row![1]), values]);
	}
	const mesh = complete(format, byIndex(rows));
	const corners = [...lines.join('\n').matchAll(/\(\s*(-?\d+),\s*(-?\d+)\)/g)];
	const [xs, ys] = [1, 2].map((axis) => corners.map((corner) => Number(corner[axis])));
	const meshMin: Point = [Math.min(...xs), Math.min(...ys)];
	const meshMax: Point = [Math.max(...xs), Math.max(...ys)];
	return meshMax[0] > meshMin[0] && meshMax[1] > meshMin[1] ? { ...mesh, meshMin, meshMax } : mesh;
}

// Comment line, column names, their values, then one line per Y from the minimum (front). A bare "0"
// (no decimal point) marks a point that was not probed.
// https://github.com/Duet3D/RepRapFirmware/blob/3.5-dev/src/Movement/BedProbing/Grid.cpp
function fromRrf(lines: string[]): ParsedMesh {
	const format = 'RepRapFirmware height map';
	const at = lines.findIndex((line) => /^(axis0,axis1,|xmin,xmax,)/.test(line));
	const values = lines[at + 1]?.split(',') ?? [];
	const field = Object.fromEntries(
		(lines[at] ?? '').split(',').map((name, i) => [name.trim(), values[i]?.trim()])
	);
	if (field.axis0 && (field.axis0 !== 'X' || field.axis1 !== 'Y'))
		throw new MeshFileError(`${format}: only X/Y height maps are supported`);
	const axis = (min: string, max: string, spacing: string, count: string) => {
		const [from, to, step, n] = [min, max, spacing, count].map((name) => Number(field[name]));
		// The last point falls short of the maximum if the spacing does not divide the range.
		const last = from + (n - 1) * step;
		return { from, to: Math.abs(to - last) < 0.5 ? to : last, n };
	};
	const x = field.axis0
		? axis('min0', 'max0', 'spacing0', 'num0')
		: axis('xmin', 'xmax', field.spacing ? 'spacing' : 'xspacing', 'xnum');
	const y = field.axis0
		? axis('min1', 'max1', 'spacing1', 'num1')
		: axis('ymin', 'ymax', field.spacing ? 'spacing' : 'yspacing', 'ynum');
	if (at < 0 || !(x.to > x.from && y.to > y.from))
		throw new MeshFileError(`${format}: the grid description is missing, copy the whole file`);
	const rows = lines
		.slice(at + 2)
		.filter(Boolean)
		.map((line) => line.split(',').map((value) => (value.trim() === '0' ? 'nan' : value.trim())));
	return {
		...complete(format, rows, [x.n, y.n]),
		meshMin: [x.from, y.from],
		meshMax: [x.to, y.to]
	};
}

function fromPlainGrid(lines: string[]): ParsedMesh {
	// Lines without any digit are captions; anything else has to be numbers.
	let rows = lines.filter((line) => /\d/.test(line)).map(tokens);
	if (lines.some((line) => /(^|[\s;])[+-]?\d+,\d+([\s;]|$)/.test(line)))
		throw new MeshFileError('Write decimals with a point, not a comma');
	if (rows.some((row) => !row.every(isValue)))
		throw new MeshFileError(`No bed mesh found. ${ACCEPTED}`);
	// A line 0 1 2 … is a column header: over rows of the same width, or with a row index column.
	const [header, ...body] = rows;
	if (header && isIndexHeader(header) && body.length > 1) {
		const indices = body.map((row) => Number(row[0]));
		const indexed =
			body.every((row) => row.length === header.length + 1) &&
			(indices.every((index, i) => index === i) ||
				indices.every((index, i) => index === body.length - 1 - i));
		if (indexed) rows = body.map((row) => row.slice(1));
		else if (body.every((row) => row.length === header.length)) rows = body;
	}
	const numbered = rows.every((row, i) => row[0] === String(i));
	if (numbered && rows.some((row) => row.some((value) => value.includes('.'))))
		throw new MeshFileError(
			'The first column looks like row numbers: remove it, or copy the line of column numbers too'
		);
	const mesh = complete('Plain grid of heights', rows);
	if (mesh.matrix.flat().some((height) => Math.abs(height) > MAX_PLAIN_HEIGHT))
		throw new MeshFileError(
			`These numbers are not heights in mm (beyond ±${MAX_PLAIN_HEIGHT}). ${ACCEPTED}`
		);
	return { ...mesh, rowOrderUnknown: true };
}

// https://www.klipper3d.org/Bed_Mesh.html and Moonraker's /printer/objects/query?bed_mesh
function fromJson(text: string): ParsedMesh {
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

// The SAVE_CONFIG block: https://www.klipper3d.org/Bed_Mesh.html#profiles
function fromConfig(text: string): ParsedMesh {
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
function fromSaved(profile: string, points: unknown, params: Fields): ParsedMesh {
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

function mesh(profile: string, min: unknown, max: unknown, matrix: unknown[]): ParsedMesh {
	const point = (value: unknown): Point =>
		Array.isArray(value) ? [toNumber(value[0]), toNumber(value[1])] : [NaN, NaN];
	const [meshMin, meshMax] = [point(min), point(max)];
	if (!(meshMax[0] > meshMin[0] && meshMax[1] > meshMin[1]))
		throw new MeshFileError(`Bed mesh "${profile}" has no usable minimum and maximum positions`);
	if (!matrix.every((row) => Array.isArray(row) && row.every(Number.isFinite)))
		throw new MeshFileError(`Bed mesh "${profile}" is not a full grid of numbers`);
	return {
		format: 'Klipper bed mesh',
		profile,
		meshMin,
		meshMax,
		matrix: matrix as number[][]
	};
}
