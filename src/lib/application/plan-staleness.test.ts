import { describe, expect, it } from 'vitest';
import { planStale, replanDue } from '../domain/session/fitting.ts';
import { measureGrid } from './measure-grid.ts';
import { placeStrip, planTape } from './pieces.ts';
import { updateSettings } from './session-files.ts';
import { createHarness } from './testing/harness.ts';

async function measured() {
	const harness = createHarness();
	await measureGrid(harness.context);
	return harness;
}

describe('a changed setting', () => {
	it('is due for planning while no tape is placed', async () => {
		const { context } = await measured();
		updateSettings(context, { originX: 2 });
		expect(planStale(context.store.state)).toBe(false);
		updateSettings(context, { maxLayers: 1 });
		expect(replanDue(context.store.state)).toBe(true);
		planTape(context);
		expect(planStale(context.store.state)).toBe(false);
	});

	it('leaves the plan alone once tape is placed, until planned again', async () => {
		const { context } = await measured();
		placeStrip(context, context.store.state.planned[0].id);
		const { planned } = context.store.state;
		updateSettings(context, { tapeCost: 100 });
		expect(planStale(context.store.state)).toBe(true);
		expect(replanDue(context.store.state)).toBe(false);
		expect(context.store.state.planned).toEqual(planned);
		updateSettings(context, { tapeCost: 10 });
		expect(planStale(context.store.state)).toBe(false);
	});

	it('is noticed on a plan from a file that does not say what it was made with', async () => {
		const { context } = await measured();
		const planSummary = { ...context.store.state.planSummary!, inputs: undefined };
		context.store.replace({ ...context.store.state, planSummary });
		updateSettings(context, { maxLayers: 1 });
		expect(planStale(context.store.state)).toBe(true);
	});

	it('plans again with other starting guesses, which fits are judged by', async () => {
		const { context } = await measured();
		context.store.replace({
			...context.store.state,
			fitted: { height: 0.05, bridgingLength: 30, rms: 0, sampleCount: 1 }
		});
		updateSettings(context, { tapeHeight: 0.1, bridgingLength: 40 });
		expect(planStale(context.store.state)).toBe(true);
	});
});
