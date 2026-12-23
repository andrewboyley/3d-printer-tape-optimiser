/**
 * @module The session file format. It is the format of the original single-file planner (short key
 * names), so files and saved browser sessions move between the two unchanged.
 */
import { SessionFormatError } from './errors.ts';
import { dropStaleRounds } from './session/fitting.ts';
import { createSession, type SessionState, type Transition } from './session/state.ts';
import { DEFAULT_SETTINGS, POSITIVE_SETTINGS, type Settings } from './settings.ts';
import { migrateLegacyScrews } from './session-migration.ts';
import { assertSessionFile, type SessionFile } from './session-schema.ts';

/** Stored name of every setting. */
export const SETTING_KEYS: Readonly<Record<keyof Settings, string>> = {
	host: 'host',
	geometryKnown: 'geomSet',
	bedWidth: 'BW',
	bedDepth: 'BD',
	originX: 'offX',
	originY: 'offY',
	tapeWidth: 'W',
	tapeHeight: 'h',
	bridgingLength: 'l',
	maxLayers: 'maxLayers',
	allowTilt: 'tilt',
	placementStep: 'step',
	gridFromX: 'gx0',
	gridToX: 'gx1',
	gridFromY: 'gy0',
	gridToY: 'gy1',
	gridColumns: 'nx',
	gridRows: 'ny',
	probeSamples: 'samples',
	safeHeight: 'safeZ',
	measureTemperature: 'measTemp',
	soakSeconds: 'soak',
	probeNoise: 'noise',
	probeOffsetX: 'probeX',
	probeOffsetY: 'probeY',
	probeOffsetKnown: 'probeSet',
	screws: 'screws',
	screwsKnown: 'screwsSet',
	threadPitch: 'pitch',
	clockwiseRaises: 'cwRaises'
};

const settingEntries = Object.entries(SETTING_KEYS) as [keyof Settings, string][];

/**
 * @param state - Session.
 * @param indent - JSON indentation, none by default.
 * @returns The session file text.
 */
export const encodeSession = (state: SessionState, indent?: number): string =>
	JSON.stringify(toFile(state), null, indent);

/**
 * Reads a file the user imports. The whole file is validated before anything is used.
 *
 * @param text - File content.
 * @returns The session, with rounds that refer to removed tape dropped.
 * @throws {@link SessionFormatError} If it is not a tape session.
 */
export function decodeSessionFile(text: string): Transition {
	return load(migrateLegacyScrews(parse(text)));
}

/**
 * Reads the session saved in the browser. Unlike an import, missing parts are filled with defaults
 * and a saved session without the geometry marker counts as already configured.
 *
 * @param text - Stored text.
 * @returns The session.
 * @throws {@link SessionFormatError} If it cannot be understood.
 */
export function decodeStoredSession(text: string): Transition {
	const data = migrateLegacyScrews(parse(text));
	if (!isObject(data)) return load(data);
	const settings = isObject(data.settings) ? data.settings : {};
	const empty = { grids: [], placed: [], planned: [], rounds: [] };
	return load({ ...empty, ...data, settings: { geomSet: true, ...settings } });
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	!!value && typeof value === 'object' && !Array.isArray(value);

function parse(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		throw new SessionFormatError('Not a tape session file: not JSON');
	}
}

function load(data: unknown): Transition {
	const storedDefaults = Object.fromEntries(
		settingEntries.map(([key, stored]) => [stored, DEFAULT_SETTINGS[key]])
	);
	assertSessionFile(
		data,
		storedDefaults,
		POSITIVE_SETTINGS.map((key) => SETTING_KEYS[key])
	);
	return dropStaleRounds(fromFile(data));
}

function toFile(state: SessionState): SessionFile {
	const { fitted, lineScan, planSummary } = state;
	return {
		settings: Object.fromEntries(
			settingEntries.map(([key, stored]) => [stored, state.settings[key]])
		),
		grids: state.measurements.map((m) => ({
			t: m.takenAt,
			pts: m.points,
			nx: m.columns,
			ny: m.rows,
			x0: m.x0,
			x1: m.x1,
			y0: m.y0,
			y1: m.y1,
			z: m.heights,
			temp: m.bedTemperature,
			src: m.source
		})),
		placed: state.placed.map(({ stripWidth, ...piece }) => ({ ...piece, w: stripWidth })),
		planned: state.planned.map(({ stripWidth, ...piece }) => ({ ...piece, w: stripWidth })),
		rounds: state.rounds.map((r) => ({
			kind: r.kind,
			points: r.points,
			dz: r.rise,
			added: r.addedIds
		})),
		params: fitted && {
			h: fitted.height,
			l: fitted.bridgingLength,
			rms: fitted.rms,
			n: fitted.sampleCount
		},
		line: lineScan && {
			pts: lineScan.points,
			before: lineScan.before,
			ids: lineScan.placedIdsBefore,
			pieceId: lineScan.pieceId,
			after: lineScan.after,
			added: lineScan.addedIds
		},
		planStats: planSummary && {
			before: planSummary.before,
			after: planSummary.after,
			e: planSummary.residual,
			candidates: planSummary.candidateCount
		},
		nextId: state.nextId
	};
}

function fromFile(file: SessionFile): SessionState {
	const fresh = createSession();
	const { params, line, planStats } = file;
	const settings = Object.fromEntries(
		settingEntries.map(([key, stored]) => [key, file.settings[stored] ?? fresh.settings[key]])
	) as unknown as Settings;
	const pieces = [...file.placed, ...file.planned];
	return {
		settings,
		measurements: file.grids.map((g) => ({
			takenAt: g.t,
			points: g.pts,
			columns: g.nx,
			rows: g.ny,
			x0: g.x0,
			x1: g.x1,
			y0: g.y0,
			y1: g.y1,
			heights: g.z,
			bedTemperature: g.temp,
			source: g.src
		})),
		placed: file.placed.map(({ w, pending, ...piece }) => ({
			...piece,
			stripWidth: w,
			pending: !!pending
		})),
		planned: file.planned.map(({ w, ...piece }) => ({ ...piece, stripWidth: w })),
		rounds: file.rounds.map((r) => ({
			kind: r.kind,
			points: r.points,
			rise: r.dz,
			addedIds: r.added
		})),
		fitted: params
			? { height: params.h, bridgingLength: params.l, rms: params.rms, sampleCount: params.n }
			: null,
		lineScan: line
			? {
					points: line.pts,
					before: line.before,
					placedIdsBefore: line.ids,
					pieceId: line.pieceId,
					after: line.after ?? null,
					addedIds: line.added
				}
			: null,
		planSummary: planStats
			? {
					before: planStats.before,
					after: planStats.after,
					residual: planStats.e,
					candidateCount: planStats.candidates
				}
			: null,
		nextId: Math.max(file.nextId ?? fresh.nextId, ...pieces.map((piece) => piece.id + 1))
	};
}
