/** @module The single path by which a whole-bed measurement, probed or imported, is recorded. */
import { isExampleMesh } from '../domain/example-mesh.ts';
import type { Grid } from '../domain/sampling.ts';
import { recordMeasurement } from '../domain/session/measurements.ts';
import { startedOver, switchesExample, type MeasurementKind } from '../domain/session/state.ts';
import type { AppContext } from './context.ts';

/** A measured grid with the conditions it was taken in. */
export interface WholeBedReading {
	grid: Grid;
	heights: number[];
	bedTemperature: number;
	source?: string;
}

/**
 * @param context - Dependencies.
 * @param kind - How it was measured.
 * @param reading - Grid, heights and temperature.
 */
export function recordWholeBed(
	{ store, clock }: AppContext,
	kind: MeasurementKind,
	{ grid, heights, bedTemperature, source }: WholeBedReading
): void {
	const state = switchesExample(store.state, isExampleMesh(heights))
		? startedOver(store.state)
		: store.state;
	store.apply(
		recordMeasurement(state, kind, {
			...grid,
			takenAt: clock.now(),
			heights,
			bedTemperature,
			source
		})
	);
}
