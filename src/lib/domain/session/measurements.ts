/** @module Transitions that bring measurements into the session. */
import { ValidationError } from '../errors.ts';
import type { Point } from '../types.ts';
import { refit } from './fitting.ts';
import {
	openScanStrip,
	piecesSinceLineScan,
	type Measurement,
	type MeasurementKind,
	type SessionState,
	type Transition
} from './state.ts';

/**
 * @param a - First list.
 * @param b - Second list.
 * @returns Whether both sample exactly the same positions.
 */
export const haveSamePoints = (a: readonly Point[], b: readonly Point[]): boolean =>
	a.length === b.length && a.every((point, i) => point[0] === b[i][0] && point[1] === b[i][1]);

/**
 * The only way a whole-bed measurement (probed grid or imported mesh) enters the session: it records
 * a fit round when comparable with the previous one, then refits and drops the old plan, so that
 * planning is due.
 *
 * @param state - Session.
 * @param kind - How it was measured.
 * @param measurement - The measurement.
 * @returns The new session and why it was or was not usable for fitting.
 */
export function recordMeasurement(
	state: SessionState,
	kind: MeasurementKind,
	measurement: Measurement
): Transition {
	const previous = state.measurements.at(-1);
	const addedIds = state.placed.filter((piece) => piece.pending).map((piece) => piece.id);
	const notices: string[] = [];
	let { rounds } = state;
	if (previous && haveSamePoints(previous.points, measurement.points)) {
		if (addedIds.length && previous.bedTemperature === measurement.bedTemperature) {
			const rise = measurement.heights.map((height, i) => height - previous.heights[i]);
			rounds = [...rounds, { kind, points: measurement.points, rise, addedIds }];
		} else if (addedIds.length)
			notices.push('Temperature differs from the previous grid: not used for fitting');
	} else if (previous)
		notices.push('Grid points changed: this grid starts a new baseline (no fit from it)');
	const refitted = refit({
		...state,
		rounds,
		placed: state.placed.map((piece) => ({ ...piece, pending: false })),
		measurements: [...state.measurements, measurement]
	});
	// The old plan was for the old heights; only an open line scan keeps its strip.
	const planned = openScanStrip(refitted.state);
	return {
		state: { ...refitted.state, planned, planSummary: null },
		notices: [...notices, ...refitted.notices]
	};
}

/**
 * Stores the "before" half of the line calibration.
 *
 * @param state - Session.
 * @param points - Scanned positions.
 * @param heights - Height at each point.
 * @param pieceId - The piece that will be stuck next.
 * @returns The new session.
 */
export function startLineScan(
	state: SessionState,
	points: Point[],
	heights: number[],
	pieceId: number
): SessionState {
	const placedIdsBefore = state.placed.map((piece) => piece.id);
	return {
		...state,
		lineScan: { points, before: heights, placedIdsBefore, pieceId, after: null }
	};
}

/**
 * @param state - Session.
 * @returns Ids of the pieces stuck since the "before" scan.
 * @throws {@link ValidationError} Without a "before" scan or a newly placed piece.
 */
export function piecesAddedSinceLineScan(state: SessionState): number[] {
	if (!state.lineScan) throw new ValidationError('Measure the line before first');
	const added = piecesSinceLineScan(state).map((piece) => piece.id);
	if (!added.length) throw new ValidationError('Mark the piece as placed first');
	return added;
}

/**
 * Completes the line calibration and refits; a changed model makes planning due.
 *
 * @param state - Session.
 * @param heights - Height at each scanned point after sticking the tape.
 * @returns The new session.
 * @throws {@link ValidationError} As {@link piecesAddedSinceLineScan}.
 */
export function finishLineScan(state: SessionState, heights: number[]): Transition {
	const addedIds = piecesAddedSinceLineScan(state);
	const scan = state.lineScan!;
	const rise = heights.map((height, i) => height - scan.before[i]);
	const refitted = refit({
		...state,
		lineScan: { ...scan, after: heights, addedIds },
		rounds: [...state.rounds, { kind: 'line', points: scan.points, rise, addedIds }]
	});
	return refitted;
}
