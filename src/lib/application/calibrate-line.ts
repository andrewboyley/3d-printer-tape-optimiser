/** @module Use case: calibrate the tape model with a line scan across the first strip. */
import { lineScanPoints, MIN_LINE_SCAN_POINTS } from '../domain/sampling.ts';
import {
	finishLineScan,
	piecesAddedSinceLineScan,
	startLineScan
} from '../domain/session/measurements.ts';
import { currentReach } from './bed-reach.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import { probePoints, type MeasurementControl } from './probe-points.ts';

/**
 * Scans across the first planned strip before it is stuck.
 *
 * @param context - Dependencies.
 * @param control - Abort and progress.
 * @throws {@link MeasurementError} Without a planned strip or with too few reachable points.
 */
export async function measureLineBefore(
	context: AppContext,
	control?: MeasurementControl
): Promise<void> {
	const first = context.store.state.planned[0];
	if (!first) throw new MeasurementError('No planned piece yet: measure the grid first');
	const points = lineScanPoints(first, currentReach(context));
	if (points.length < MIN_LINE_SCAN_POINTS)
		throw new MeasurementError(
			`Strip ${first.number} is too close to the unreachable area for a line scan`
		);
	const heights = await probePoints(context, points, 'Line before', control);
	context.store.replace(startLineScan(context.store.state, points, heights, first.id));
}

/**
 * Repeats the scan once the strip is stuck, then fits and replans. Fails before moving if there is
 * nothing to compare.
 *
 * @param context - Dependencies.
 * @param control - Abort and progress.
 * @throws {@link ValidationError} Without a "before" scan or a newly placed piece.
 */
export async function measureLineAfter(
	context: AppContext,
	control?: MeasurementControl
): Promise<void> {
	piecesAddedSinceLineScan(context.store.state);
	const { points } = context.store.state.lineScan!;
	const heights = await probePoints(context, points, 'Line after', control);
	context.store.apply(finishLineScan(context.store.state, heights));
}
