/** @module Use case: probe the whole bed. */
import { measurementGrid } from '../domain/sampling.ts';
import { currentReach } from './bed-reach.ts';
import type { AppContext } from './context.ts';
import { probePoints, type MeasurementControl } from './probe-points.ts';
import { recordWholeBed } from './record-whole-bed.ts';

/**
 * @param context - Dependencies.
 * @returns The grid that {@link measureGrid} would probe with the current settings.
 */
export const plannedGrid = (context: AppContext) =>
	measurementGrid(context.store.state.settings, currentReach(context));

/**
 * Probes the grid, records it and replans.
 *
 * @param context - Dependencies.
 * @param control - Abort and progress.
 * @throws As {@link probePoints}.
 */
export async function measureGrid(
	context: AppContext,
	control?: MeasurementControl
): Promise<void> {
	const grid = plannedGrid(context);
	const bedTemperature = context.store.state.settings.measureTemperature;
	const heights = await probePoints(context, grid.points, 'Grid', control);
	recordWholeBed(context, 'grid', { grid, heights, bedTemperature });
}
