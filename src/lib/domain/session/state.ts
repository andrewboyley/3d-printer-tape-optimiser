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
	/** `'line'`: a single probed line, only in sessions of older versions. */
	kind: MeasurementKind | 'line';
	points: Point[];
	rise: number[];
	addedIds: number[];
	/** Index of the baseline measurement, when recorded by this version. */
	baseline?: number;
	/** Index of the measurement that closed this comparison. */
	after?: number;
	/** A historical comparison no longer eligible for learning or retry. */
	retired?: boolean;
}

/** Predicted effect of the current plan. */
export interface PlanSummary {
	before: Pick<Flatness, 'rms' | 'pv'>;
	after: Pick<Flatness, 'rms' | 'pv'>;
	residual: number[];
	candidateCount: number;
	/** The plan settings it was made with; taken from the settings on loading if a file lacks them. */
	inputs: Partial<Settings>;
	/** The tape model and strips it was made with, see `planBasis`; not in files of the original planner. */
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
	/** Saved parameters retained for export, but not used when no current fit is accepted. */
	savedFitted?: FittedModel | null;
	/** Original imported parameters retained separately from later fits. */
	originalFitted?: FittedModel | null;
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
