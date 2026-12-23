/** @module Figures of the measurement history, the plan, the screw tweak and the fit rounds. */
import { formatHeight } from '../../domain/format.ts';
import { flatness, planeResidual } from '../../domain/plane.ts';
import { haveSamePoints } from '../../domain/session/measurements.ts';
import {
	piecesById,
	planeFreedomOf,
	screwPlan,
	tapeModelOf,
	type SessionState
} from '../../domain/session/state.ts';
import { predictedRise } from '../../domain/tape-model.ts';

const MIN_SCREWS_FOR_TILT = 3;

/** A row of the measurement history, formatted. */
export interface MeasurementRow {
	takenAt: number;
	bedTemperature: number | 'off';
	rms: string;
	peakToValley: string;
	/** RMS of the change against the previous comparable measurement, or `''`. */
	change: string;
}

/**
 * @param state - Session.
 * @returns One row per measurement.
 */
export function measurementRows(state: SessionState): MeasurementRow[] {
	const freedom = planeFreedomOf(state.settings);
	return state.measurements.map((measurement, i) => {
		const { points, heights, takenAt, bedTemperature } = measurement;
		const own = flatness(planeResidual(points, heights, freedom));
		const previous = state.measurements[i - 1];
		let change = '';
		if (previous && haveSamePoints(previous.points, points)) {
			const rise = heights.map((height, k) => height - previous.heights[k]);
			change = formatHeight(flatness(planeResidual(points, rise, freedom)).rms);
		}
		return {
			takenAt,
			bedTemperature: bedTemperature || 'off',
			rms: formatHeight(own.rms),
			peakToValley: formatHeight(own.pv),
			change
		};
	});
}

/** A row of the fit table. */
export interface FitRow {
	kind: string;
	pieces: string;
	measuredRise: string;
	modelRise: string;
}

/**
 * @param state - Session.
 * @returns Per round, the measured and the modelled peak-to-valley rise, plane removed.
 */
export function fitRows(state: SessionState): FitRow[] {
	const freedom = planeFreedomOf(state.settings);
	const model = tapeModelOf(state);
	return state.rounds.map(({ kind, points, rise, addedIds }) => {
		const pieces = piecesById(state, addedIds);
		const predicted = points.map((point) => predictedRise(pieces, point, model));
		return {
			kind,
			pieces: addedIds.map((id) => `✓${id}`).join(' '),
			measuredRise: formatHeight(flatness(planeResidual(points, rise, freedom)).pv),
			modelRise: formatHeight(flatness(planeResidual(points, predicted, freedom)).pv)
		};
	});
}

/**
 * @param state - Session.
 * @returns The screw turns the plan assumes, one line each; empty unless tilt may be removed.
 */
export function screwTweaks(state: SessionState): string[] {
	const { allowTilt, screws } = state.settings;
	if (!allowTilt || screws.length < MIN_SCREWS_FOR_TILT) return [];
	return (screwPlan(state) ?? [])
		.slice(1)
		.map(
			({ name, rise, direction, degrees }) =>
				`${name}: ${rise > 0 ? 'raise' : 'lower'} ${formatHeight(Math.abs(rise))} mm = ${direction} from above, ${degrees}°`
		);
}
