/** @module Transitions that bring measurements into the session. */
import type { Point } from '../types.ts';
import { owedMeasurement, refit } from './fitting.ts';
import type { Measurement, MeasurementKind, SessionState, Transition } from './state.ts';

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
	let previous = state.measurements.at(-1);
	let addedIds = state.placed.filter((piece) => piece.pending).map((piece) => piece.id);
	const rejected = state.rounds.at(-1);
	let retry = false;
	if (!addedIds.length && rejected && owedMeasurement(state)) {
		const after = state.measurements.at(-1);
		for (let i = state.measurements.length - 2; after && i >= 0; i--) {
			const before = state.measurements[i];
			if (
				haveSamePoints(before.points, rejected.points) &&
				haveSamePoints(after.points, rejected.points) &&
				rejected.rise.every((value, j) => value === after.heights[j] - before.heights[j])
			) {
				previous = before;
				addedIds = rejected.addedIds;
				retry = true;
				break;
			}
		}
	}
	const notices: string[] = [];
	let { rounds } = state;
	if (previous && haveSamePoints(previous.points, measurement.points)) {
		if (
			addedIds.length &&
			previous.bedTemperature === measurement.bedTemperature &&
			(!retry ||
				!state.measurements.at(-1)?.heights.every((height, i) => height === measurement.heights[i]))
		) {
			const rise = measurement.heights.map((height, i) => height - previous.heights[i]);
			rounds = [...rounds, { kind, points: measurement.points, rise, addedIds }];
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
