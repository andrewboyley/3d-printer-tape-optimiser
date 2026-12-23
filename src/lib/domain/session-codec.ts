/**
 * @module The session file format. It is the format of the original single-file planner (short key
 * names), so files and saved browser sessions move between the two unchanged.
 */
import { SessionFormatError } from './errors.ts';
import {
	dropStaleRounds,
	planBasis,
	refit,
	summarisePlan,
	withinLimits
} from './session/fitting.ts';
import { numberStrips } from './session/numbering.ts';
import {
	createSession,
	openScanStrip,
	type SessionState,
	type Transition
} from './session/state.ts';
import {
	DEFAULT_SETTINGS,
	NON_NEGATIVE_SETTINGS,
	POSITIVE_SETTINGS,
	type Settings
} from './settings.ts';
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
	tapeCost: 'tapeCost', // not in the original planner, which ignores it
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
		POSITIVE_SETTINGS.map((key) => SETTING_KEYS[key]),
		NON_NEGATIVE_SETTINGS.map((key) => SETTING_KEYS[key])
	);
	const read = dropStaleRounds(fromFile(data));
	const loaded = { ...read, state: completePlan(read.state) };
	const { fitted, settings } = loaded.state;
	if (!fitted || withinLimits(fitted, settings)) return loaded;
	// Older versions believed almost any fit.
	const refitted = refit(loaded.state);
	return { state: refitted.state, notices: [...loaded.notices, ...refitted.notices] };
}

/** Fills in what a file of the original planner, or a hand-made one, does not say about its plan. */
function completePlan(state: SessionState): SessionState {
	const { planSummary, planned, measurements } = state;
	if (planSummary)
		return planSummary.basis
			? state
			: { ...state, planSummary: { ...planSummary, basis: planBasis(state) } };
	// A lone line scan strip is what a new measurement leaves until it is planned.
	const unplanned = planned.length === openScanStrip(state).length;
	return unplanned || !measurements.length ? state : summarisePlan(state);
}

type Measurement = SessionState['measurements'][number];
type Planned = SessionState['planned'][number];
type Round = SessionState['rounds'][number];
type Fitted = NonNullable<SessionState['fitted']>;
type LineScan = NonNullable<SessionState['lineScan']>;
type PlanSummary = NonNullable<SessionState['planSummary']>;

type StoredGrid = SessionFile['grids'][number];
type StoredPlaced = SessionFile['placed'][number];
type StoredRound = SessionFile['rounds'][number];
type StoredParams = NonNullable<SessionFile['params']>;
type StoredLine = NonNullable<SessionFile['line']>;
type StoredPlanStats = NonNullable<SessionFile['planStats']>;

function toFile(state: SessionState): SessionFile {
	const { fitted, lineScan, planSummary } = state;
	return {
		settings: settingsToFile(state.settings),
		grids: state.measurements.map(measurementToFile),
		placed: state.placed.map(pieceToFile),
		planned: state.planned.map(pieceToFile),
		rounds: state.rounds.map(roundToFile),
		params: fitted && fittedToFile(fitted),
		line: lineScan && lineScanToFile(lineScan),
		planStats: planSummary && planSummaryToFile(planSummary),
		nextId: state.nextId
	};
}

const settingsToFile = (settings: Settings): SessionFile['settings'] =>
	Object.fromEntries(settingEntries.map(([key, stored]) => [stored, settings[key]]));

const measurementToFile = (m: Measurement): StoredGrid => ({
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
});

const pieceToFile = <T extends Planned>({ stripWidth, number, ...piece }: T) => ({
	...piece,
	w: stripWidth,
	num: number
});

const roundToFile = (r: Round): StoredRound => ({
	kind: r.kind,
	points: r.points,
	dz: r.rise,
	added: r.addedIds
});

const fittedToFile = (fitted: Fitted): StoredParams => ({
	h: fitted.height,
	l: fitted.bridgingLength,
	rms: fitted.rms,
	n: fitted.sampleCount
});

const lineScanToFile = (line: LineScan): StoredLine => ({
	pts: line.points,
	before: line.before,
	ids: line.placedIdsBefore,
	pieceId: line.pieceId,
	after: line.after,
	added: line.addedIds
});

const planSummaryToFile = (summary: PlanSummary): StoredPlanStats => ({
	before: summary.before,
	after: summary.after,
	e: summary.residual,
	candidates: summary.candidateCount,
	inputs: summary.inputs,
	basis: summary.basis,
	stuck: summary.stuck
});

function fromFile(file: SessionFile): SessionState {
	const { params, line, planStats } = file;
	return {
		settings: settingsFromFile(file.settings),
		measurements: file.grids.map(measurementFromFile),
		...piecesFromFile(file),
		rounds: file.rounds.map(roundFromFile),
		fitted: params ? fittedFromFile(params) : null,
		lineScan: line ? lineScanFromFile(line) : null,
		planSummary: planStats ? planSummaryFromFile(planStats) : null,
		nextId: nextFreeId(file)
	};
}

/** Settings the file lacks keep their defaults. */
function settingsFromFile(stored: SessionFile['settings']): Settings {
	const { settings } = createSession();
	return Object.fromEntries(
		settingEntries.map(([key, name]) => [key, stored[name] ?? settings[key]])
	) as unknown as Settings;
}

const measurementFromFile = (g: StoredGrid): Measurement => ({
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
});

const isNumbered = (num: unknown): num is number => Number.isInteger(num) && (num as number) > 0;

/**
 * Pieces without a usable number, as in older files, are numbered in id order after the others, the
 * same way on every load.
 */
function piecesFromFile({
	placed,
	planned
}: SessionFile): Pick<SessionState, 'placed' | 'planned'> {
	const all = [...placed, ...planned];
	const taken = all.map(({ num }) => (isNumbered(num) ? num : 0));
	const unnumbered = all.filter(({ num }) => !isNumbered(num)).sort((a, b) => a.id - b.id);
	const given = new Map(
		numberStrips(unnumbered, Math.max(0, ...taken)).map(({ id, number }) => [id, number])
	);
	const read = ({ w, num, ...piece }: StoredPlaced) => ({
		...piece,
		stripWidth: w,
		number: isNumbered(num) ? num : given.get(piece.id)!
	});
	return {
		placed: placed.map((stored) => ({ ...read(stored), pending: !!stored.pending })),
		planned: planned.map((stored) => {
			const piece: Planned & { pending?: boolean } = read(stored);
			delete piece.pending;
			return piece;
		})
	};
}

const roundFromFile = (r: StoredRound): Round => ({
	kind: r.kind,
	points: r.points,
	rise: r.dz,
	addedIds: r.added
});

const fittedFromFile = (params: StoredParams): Fitted => ({
	height: params.h,
	bridgingLength: params.l,
	rms: params.rms,
	sampleCount: params.n
});

const lineScanFromFile = (line: StoredLine): LineScan => ({
	points: line.pts,
	before: line.before,
	placedIdsBefore: line.ids,
	pieceId: line.pieceId,
	after: line.after ?? null,
	addedIds: line.added
});

const planSummaryFromFile = (stats: StoredPlanStats): PlanSummary => ({
	before: stats.before,
	after: stats.after,
	residual: stats.e,
	candidateCount: stats.candidates,
	...(isObject(stats.inputs) && { inputs: stats.inputs }),
	...(typeof stats.basis === 'string' && { basis: stats.basis }),
	...(Array.isArray(stats.stuck) && { stuck: stats.stuck })
});

/** Above every stored id, even if the file's counter is missing or behind. */
function nextFreeId({ nextId, placed, planned }: SessionFile): number {
	const taken = [...placed, ...planned].map((piece) => piece.id + 1);
	return Math.max(nextId ?? createSession().nextId, ...taken);
}
