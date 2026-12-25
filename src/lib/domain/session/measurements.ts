/** @module Transitions that bring measurements into the session. */
import type { Point } from '../types.ts';
import { owedMeasurement, refit, retryBaseline } from './fitting.ts';
import type { Measurement, MeasurementKind, SessionState, Transition } from './state.ts';

/**
 * @param a - First list.
 * @param b - Second list.
 * @returns Whether both sample exactly the same positions.
 */
export const haveSamePoints = (a: readonly Point[], b: readonly Point[]): boolean =>
	a.length === b.length && a.every((point, i) => point[0] === b[i][0] && point[1] === b[i][1]);

/** What the next measurement will be compared with, and the tape that comparison tests. */
export interface NextComparison {
	baseline: Measurement;
	addedIds: number[];
	/** Whether this repeats the unbelieved last round rather than following the latest measurement. */
	retry: boolean;
}

/**
 * Newly stuck tape is compared with the latest measurement. Without any, an owed round is retried
 * against its own baseline.
 *
 * @param state - Session.
 * @returns The comparison, or `null` when the next measurement tests no tape: none is waiting, or the
 * owed round's baseline cannot be identified.
 */
export function nextComparison(state: SessionState): NextComparison | null {
	const addedIds = state.placed.filter((piece) => piece.pending).map((piece) => piece.id);
	if (addedIds.length) {
		const baseline = state.measurements.at(-1);
		return baseline ? { baseline, addedIds, retry: false } : null;
	}
	if (!owedMeasurement(state)) return null;
	const round = state.rounds.at(-1)!;
	const baseline = retryBaseline(state, round);
	return baseline ? { baseline, addedIds: round.addedIds, retry: true } : null;
}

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
	const comparison = nextComparison(state);
	const previous = comparison?.baseline ?? state.measurements.at(-1);
	const addedIds = comparison?.addedIds ?? [];
	const retry = !!comparison?.retry;
	const rejected = state.rounds.at(-1);
	// An owed round that this measurement does not retry is given up.
	const retire = !retry && !!owedMeasurement(state);
	const notices: string[] = [];
	let { rounds } = state;
	if (retire) {
		rounds = [...rounds.slice(0, -1), { ...rejected!, retired: true }];
		notices.push(
			'Earlier comparison retained but retired; this measurement starts a new baseline.'
		);
	}
	const last = state.measurements.at(-1);
	if (previous && haveSamePoints(previous.points, measurement.points)) {
		if (
			addedIds.length &&
			previous.bedTemperature === measurement.bedTemperature &&
			(!retry ||
				!last ||
				!haveSamePoints(last.points, measurement.points) ||
				last.bedTemperature !== measurement.bedTemperature ||
				!last.heights.every((height, i) => height === measurement.heights[i]))
		) {
			const rise = measurement.heights.map((height, i) => height - previous.heights[i]);
			if (retry) rounds = [...rounds.slice(0, -1), { ...rejected!, retired: true }];
			rounds = [
				...rounds,
				{
					kind,
					points: measurement.points,
					rise,
					addedIds,
					baseline: state.measurements.indexOf(previous),
					after: state.measurements.length
				}
			];
		} else if (addedIds.length && previous.bedTemperature !== measurement.bedTemperature)
			notices.push('Temperature differs from the previous grid: not used for fitting');
	} else if (previous)
		notices.push('Grid points changed: this grid starts a new baseline (no fit from it)');
	const refitted = refit({
		...state,
		rounds,
		placed: state.placed.map((piece) => ({ ...piece, pending: false })),
		measurements: [...state.measurements, measurement]
	});
	// The old plan was for the old heights.
	return {
		state: { ...refitted.state, planned: [], planSummary: null },
		notices: [...notices, ...refitted.notices]
	};
}
