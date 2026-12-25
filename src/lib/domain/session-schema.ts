/** @module Shape of a session file and its validation. This is a trust boundary. */
import { SessionFormatError } from './errors.ts';
import type { Point } from './types.ts';

interface StoredPiece {
	id: number;
	x0: number;
	x1: number;
	y0: number;
	y1: number;
	w?: number;
	pending?: boolean;
	/** Not in the original planner, which keeps it unread. Not validated: unusable ones are replaced. */
	num?: unknown;
}

interface StoredStats {
	rms: number;
	pv: number;
}

/** A session file, with the original planner's key names. */
export interface SessionFile {
	settings: Record<string, unknown>;
	grids: {
		t: number;
		pts: Point[];
		nx: number;
		ny: number;
		x0: number;
		x1: number;
		y0: number;
		y1: number;
		z: number[];
		temp: number;
		src?: string;
	}[];
	placed: StoredPiece[];
	planned: StoredPiece[];
	rounds: {
		kind: 'grid' | 'mesh' | 'line';
		points: Point[];
		dz: number[];
		added: number[];
		baseline?: number;
		after?: number;
		retired?: boolean;
	}[];
	params?: { h: number; l: number; rms: number; n: number } | null;
	originalParams?: { h: number; l: number; rms: number; n: number } | null;
	/** True when params are retained for export but are not a currently accepted fit. */
	paramsUntrusted?: boolean;
	/** The line scan of the original planner and older versions. Not validated: never read. */
	line?: unknown;
	planStats?: {
		before: StoredStats;
		after: StoredStats;
		e: number[];
		candidates: number;
		/** Not in the original planner, which ignores it. Not validated: only ever compared. */
		inputs?: unknown;
		/** Likewise. */
		basis?: unknown;
		stuck?: unknown;
	} | null;
	nextId?: number;
}

type Check = (value: unknown) => boolean;
type Fields = Record<string, unknown>;

const isNumber: Check = (value) => Number.isFinite(value);
const isInteger: Check = (value) => Number.isInteger(value);
const isObject = (value: unknown): value is Fields =>
	!!value && typeof value === 'object' && !Array.isArray(value);
const isArrayOf = (value: unknown, check: Check, length?: number): value is unknown[] =>
	Array.isArray(value) && (length === undefined || value.length === length) && value.every(check);
const hasNumbers = (value: unknown, keys: string): value is Fields =>
	isObject(value) && keys.split(' ').every((key) => isNumber(value[key]));
const isPoints = (value: unknown): value is unknown[] =>
	isArrayOf(value, (point) => isArrayOf(point, isNumber, 2));
const isIds: Check = (value) => isArrayOf(value, isInteger);
const lengthOf = (value: unknown): number | undefined =>
	Array.isArray(value) ? value.length : undefined;

const isPiece: Check = (value) => {
	if (!hasNumbers(value, 'id x0 x1 y0 y1') || !isInteger(value.id)) return false;
	const { x0, x1, y0, y1 } = value as unknown as StoredPiece;
	return x1 > x0 && y1 > y0;
};

// Screw names reach markup, hence the refusal of "<".
const isScrew: Check = (value) =>
	hasNumbers(value, 'x y') && typeof value.name === 'string' && !value.name.includes('<');

const isGrid: Check = (value) => {
	if (!hasNumbers(value, 't temp nx ny x0 x1 y0 y1')) return false;
	const { nx, ny, pts, z } = value as Fields & { nx: number; ny: number };
	return (
		isInteger(nx) &&
		isInteger(ny) &&
		nx > 1 &&
		ny > 1 &&
		isPoints(pts) &&
		pts.length === nx * ny &&
		isArrayOf(z, isNumber, pts.length)
	);
};

const isRound: Check = (value) =>
	isObject(value) &&
	['grid', 'mesh', 'line'].includes(value.kind as string) &&
	isPoints(value.points) &&
	isArrayOf(value.dz, isNumber, lengthOf(value.points)) &&
	isIds(value.added) &&
	(value.baseline === undefined ||
		(isInteger(value.baseline) && (value.baseline as number) >= 0)) &&
	(value.after === undefined || (isInteger(value.after) && (value.after as number) >= 0)) &&
	(value.retired === undefined || typeof value.retired === 'boolean');

const isPlanStats = (value: unknown, pointCount: number | undefined): boolean =>
	isObject(value) &&
	hasNumbers(value.before, 'rms pv') &&
	hasNumbers(value.after, 'rms pv') &&
	isNumber(value.candidates) &&
	isArrayOf(value.e, isNumber, pointCount);

function must(ok: boolean, part: string): void {
	if (!ok) throw new SessionFormatError(`Not a tape session file: bad ${part}`);
}

/**
 * @param data - Parsed file content.
 * @param defaults - Default of every known setting by stored name; gives the expected types.
 * @param positive - Stored names of settings that must be above zero.
 * @param nonNegative - Stored names of settings that may be zero but not less.
 * @throws {@link SessionFormatError} Naming the first part that is wrong.
 */
export function assertSessionFile(
	data: unknown,
	defaults: Record<string, unknown>,
	positive: readonly string[],
	nonNegative: readonly string[]
): asserts data is SessionFile {
	must(isObject(data) && isObject(data.settings), 'settings');
	const file = data as Fields & { settings: Fields };
	assertSettings(file.settings, defaults, positive, nonNegative);
	must(isArrayOf(file.grids, isGrid), 'grids');
	must(isArrayOf(file.placed, isPiece), 'placed pieces');
	must(isArrayOf(file.planned, isPiece), 'planned pieces');
	must(isArrayOf(file.rounds, isRound), 'rounds');
	must(file.params == null || hasNumbers(file.params, 'h l rms n'), 'params');
	must(
		file.originalParams == null || hasNumbers(file.originalParams, 'h l rms n'),
		'originalParams'
	);
	must(
		file.paramsUntrusted === undefined || typeof file.paramsUntrusted === 'boolean',
		'paramsUntrusted'
	);
	const latest = (file.grids as { pts: unknown[] }[]).at(-1);
	must(file.planStats == null || isPlanStats(file.planStats, latest?.pts.length), 'plan');
	must(file.nextId === undefined || isInteger(file.nextId), 'nextId');
}

function assertSettings(
	settings: Fields,
	defaults: Record<string, unknown>,
	positive: readonly string[],
	nonNegative: readonly string[]
): void {
	for (const [name, value] of Object.entries(settings)) {
		if (!(name in defaults)) continue;
		const sameType =
			typeof value === typeof defaults[name] && (typeof value !== 'number' || isNumber(value));
		must(name === 'screws' ? isArrayOf(value, isScrew) : sameType, `setting ${name}`);
	}
	for (const name of positive)
		must(!(name in settings) || (settings[name] as number) > 0, `setting ${name}`);
	for (const name of nonNegative)
		must(!(name in settings) || (settings[name] as number) >= 0, `setting ${name}`);
}
