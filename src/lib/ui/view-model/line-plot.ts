/** @module Data of the calibration line plot: measured rise against the model. */
import { piecesById, tapeModelOf, type SessionState } from '../../domain/session/state.ts';
import { predictedRise } from '../../domain/tape-model.ts';

const MIN_TOP = 0.01;

/** Everything the plot draws. */
export interface LinePlot {
	/** Bed axis the line runs along. */
	axis: 'X' | 'Y';
	positions: number[];
	/** Measured rise, mean offset to the model removed. */
	measured: number[];
	predicted: number[];
	low: number;
	high: number;
	height: number;
	bridgingLength: number;
}

/**
 * @param state - Session.
 * @returns The plot, or `null` until both halves of the line scan exist.
 */
export function linePlot(state: SessionState): LinePlot | null {
	const scan = state.lineScan;
	if (!scan?.after) return null;
	const { points, before, after } = scan;
	const axis = points[0][0] === points.at(-1)![0] ? 'Y' : 'X';
	const model = tapeModelOf(state);
	const pieces = piecesById(state, scan.addedIds ?? []);
	const rise = after.map((height, i) => height - before[i]);
	const predicted = points.map((point) => predictedRise(pieces, point, model));
	// For display only: homing differences shift the whole line.
	const offset = rise.reduce((sum, value, i) => sum + value - predicted[i], 0) / rise.length;
	const measured = rise.map((value) => value - offset);
	return {
		axis,
		positions: points.map((point) => point[axis === 'Y' ? 1 : 0]),
		measured,
		predicted,
		low: Math.min(...measured, ...predicted, 0),
		high: Math.max(...measured, ...predicted, MIN_TOP),
		...model
	};
}
