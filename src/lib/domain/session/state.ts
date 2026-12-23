/** @module The session: everything that is saved, and the values derived from it. */
import { isExampleMesh } from '../example-mesh.ts';
import type { FittedModel } from '../fit.ts';
import { fitPlane, type Flatness, type PlaneFreedom } from '../plane.ts';
import { screwAdjustments, type ScrewAdjustment } from '../screws.ts';
import { DEFAULT_SETTINGS, type Settings } from '../settings.ts';
import type { Grid } from '../sampling.ts';
import { predictedRise } from '../tape-model.ts';
import type { Piece, Point, TapeModel } from '../types.ts';

/** How a whole-bed measurement or comparison was obtained. */
export type MeasurementKind = 'grid' | 'mesh';

/** A whole-bed measurement. */
export interface Measurement extends Grid {
	/** Epoch milliseconds. */
	takenAt: number;
	heights: number[];
	bedTemperature: number;
	/** Where it came from, when not probed by this app. */
	source?: string;
}

/** A strip stuck on the bed. */
export interface PlacedPiece extends Piece {
	/** True until a measurement has included it. */
	pending: boolean;
}

/** A before/after comparison usable for fitting. */
export interface Round {
	kind: MeasurementKind | 'line';
	points: Point[];
	rise: number[];
	addedIds: number[];
}

/** The calibration line across one strip. */
export interface LineScan {
	points: Point[];
	before: number[];
	/** Pieces already on the bed when "before" was measured. */
	placedIdsBefore: number[];
	pieceId?: number;
	after: number[] | null;
	addedIds?: number[];
}

/** Predicted effect of the current plan. */
export interface PlanSummary {
	before: Pick<Flatness, 'rms' | 'pv'>;
	after: Pick<Flatness, 'rms' | 'pv'>;
	residual: number[];
	candidateCount: number;
	/** The plan settings it was made with; not in files of the original planner. */
	inputs?: Partial<Settings>;
	/** The tape model and strips it was made with, see `planBasis`; likewise not in those files. */
	basis?: string;
	/** Ids of the pieces that were on the bed when it was made; likewise. */
	stuck?: number[];
}

/** The whole saved state. Treat it as immutable: transitions return a new one. */
export interface SessionState {
	settings: Settings;
	measurements: Measurement[];
	placed: PlacedPiece[];
	planned: Piece[];
	rounds: Round[];
	fitted: FittedModel | null;
	lineScan: LineScan | null;
	planSummary: PlanSummary | null;
	nextId: number;
}

/** A new state plus what the user should be told about the change. */
export interface Transition {
	state: SessionState;
	notices: string[];
}

/** @returns An empty session with default settings. */
export const createSession = (): SessionState => ({
	settings: { ...DEFAULT_SETTINGS, screws: [] },
	measurements: [],
	placed: [],
	planned: [],
	rounds: [],
	fitted: null,
	lineScan: null,
	planSummary: null,
	nextId: 1
});

/**
 * @param state - Session.
 * @returns An empty session with the same settings, as for a bed not yet measured.
 */
export const startedOver = ({ settings }: SessionState): SessionState => ({
	...createSession(),
	settings
});

/**
 * @param state - Session.
 * @param example - Whether the measurement about to be recorded is the example mesh.
 * @returns Whether it must not be compared with what the session holds: one is made up, one is not.
 */
export const switchesExample = ({ measurements }: SessionState, example: boolean): boolean => {
	const latest = measurements.at(-1);
	return !!latest && isExampleMesh(latest.heights) !== example;
};

/**
 * @param state - Session.
 * @param example - As for {@link switchesExample}.
 * @returns Whether switching would lose real measurements or placed strips, so to ask first.
 */
export const switchLosesData = (state: SessionState, example: boolean): boolean =>
	switchesExample(state, example) && (example || state.placed.length > 0);

/**
 * @param state - Session.
 * @returns Whether the bed has been measured.
 */
export const hasMeasurement = ({ measurements }: SessionState): boolean => measurements.length > 0;

/**
 * @param state - Session.
 * @returns Whether the tape model comes from measurements of tape.
 */
export const isCalibrated = ({ fitted, lineScan }: SessionState): boolean =>
	!!(fitted || lineScan?.after);

/**
 * @param state - Session.
 * @returns Whether a line scan has its "before" half only.
 */
export const lineScanOpen = ({ lineScan }: SessionState): boolean => !!lineScan && !lineScan.after;

/**
 * @param state - Session.
 * @returns The planned strip an open line scan was started on, which planning must keep; at most one.
 */
export const openScanStrip = (state: SessionState): Piece[] =>
	lineScanOpen(state) ? state.planned.filter((piece) => piece.id === state.lineScan!.pieceId) : [];

/**
 * @param state - Session.
 * @returns The pieces stuck since the "before" line scan; none without a scan.
 */
export const piecesSinceLineScan = ({ lineScan, placed }: SessionState): PlacedPiece[] =>
	lineScan ? placed.filter((piece) => !lineScan.placedIdsBefore.includes(piece.id)) : [];

/**
 * @param state - Session.
 * @returns The number of the strip the line scan is about: the one an open scan was started on, else
 * the next one to place.
 */
export function lineStripNumber({ lineScan, placed, planned }: SessionState): number | undefined {
	const id = lineScan && !lineScan.after ? lineScan.pieceId : undefined;
	return ([...placed, ...planned].find((piece) => piece.id === id) ?? planned[0])?.number;
}

/**
 * @param state - Session.
 * @returns The fitted model, or the starting guesses while nothing has been fitted.
 */
export const tapeModelOf = ({ fitted, settings }: SessionState): TapeModel =>
	fitted
		? { height: fitted.height, bridgingLength: fitted.bridgingLength }
		: { height: settings.tapeHeight, bridgingLength: settings.bridgingLength };

/**
 * @param settings - Session settings.
 * @returns What plans and flatness figures may subtract.
 */
export const planeFreedomOf = ({ allowTilt }: Settings): PlaneFreedom =>
	allowTilt ? 'offset-and-tilt' : 'offset';

/**
 * @param state - Session.
 * @param ids - Ids of placed pieces.
 * @returns The pieces, in the order asked for.
 */
export const piecesById = (state: SessionState, ids: readonly number[]): PlacedPiece[] =>
	ids.flatMap((id) => state.placed.filter((piece) => piece.id === id));

/**
 * @param state - Session.
 * @returns The latest heights with the predicted rise of not yet measured tape added, or `null`
 * without a measurement.
 */
export function effectiveHeights(state: SessionState): number[] | null {
	const latest = state.measurements.at(-1);
	if (!latest) return null;
	const model = tapeModelOf(state);
	const pending = state.placed.filter((piece) => piece.pending);
	return latest.heights.map(
		(height, i) => height + predictedRise(pending, latest.points[i], model)
	);
}

/**
 * @param state - Session.
 * @returns How to turn the screws to remove the tilt, or `null` without a measurement.
 */
export function screwPlan(state: SessionState): ScrewAdjustment[] | null {
	const latest = state.measurements.at(-1);
	const heights = effectiveHeights(state);
	if (!latest || !heights) return null;
	const { screws, threadPitch, clockwiseRaises } = state.settings;
	return screwAdjustments(screws, fitPlane(latest.points, heights), threadPitch, clockwiseRaises);
}
