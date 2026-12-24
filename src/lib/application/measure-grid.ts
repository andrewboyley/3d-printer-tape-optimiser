/** @module Use case: probe the whole bed. */
import { nozzlePositionFor } from '../domain/geometry.ts';
import { measurementGrid } from '../domain/sampling.ts';
import { currentReach, travelLimits } from './bed-reach.ts';
import type { AppContext } from './context.ts';
import { measurePrepared, type CommandControl } from './prepare.ts';
import { liftNozzle, probePoints } from './probe-points.ts';
import { recordWholeBed } from './record-whole-bed.ts';

/**
 * @param context - Dependencies.
 * @returns The grid that {@link measureGrid} would probe with the current settings.
 */
export const plannedGrid = (context: AppContext) =>
	measurementGrid(context.store.state.settings, currentReach(context));

/**
 * @param context - Dependencies.
 * @returns How hot the bed will be while probing now: the setting, or with heating off whatever the
 * bed is still set to.
 */
export const probingTemperature = ({ store, printer }: AppContext): number =>
	store.state.settings.measureTemperature || printer.status().bedTarget || 0;

/**
 * Prepares the printer, probes the grid, records it and replans.
 *
 * @param context - Dependencies.
 * @param control - Confirmation, abort and progress.
 * @throws As {@link measurePrepared}.
 */
export async function measureGrid(
	context: AppContext,
	control: CommandControl = {}
): Promise<void> {
	const { grid, heights, bedTemperature } = await measurePrepared(context, control, {
		plan: (settings) => {
			const grid = plannedGrid(context);
			const limits = travelLimits(context);
			const targets = grid.points.map((point) => nozzlePositionFor(settings, limits, point));
			return { grid, targets };
		},
		probe: async ({ grid, targets }, sequence) => {
			const bedTemperature = probingTemperature(context);
			const heights = await probePoints(context, targets, sequence);
			return { grid, heights, bedTemperature };
		},
		lift: liftNozzle
	});
	recordWholeBed(context, 'grid', { grid, heights, bedTemperature });
}
