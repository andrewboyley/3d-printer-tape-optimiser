/** @module What the connected (or assumed) printer can reach. */
import { assumedTravelLimits, probeReach, type TravelLimits } from '../domain/geometry.ts';
import type { Rect } from '../domain/types.ts';
import type { AppContext } from './context.ts';

/**
 * @param context - Dependencies.
 * @returns The printer's travel limits, or limits assumed from the bed settings until it reports them.
 */
export function travelLimits({ printer, store }: AppContext): TravelLimits {
	const { axisMinimum, axisMaximum } = printer.status();
	const assumed = assumedTravelLimits(store.state.settings);
	return { min: axisMinimum ?? assumed.min, max: axisMaximum ?? assumed.max };
}

/**
 * @param context - Dependencies.
 * @returns The box the probe can reach, in bed mm.
 */
export const currentReach = (context: AppContext): Rect =>
	probeReach(context.store.state.settings, travelLimits(context));
