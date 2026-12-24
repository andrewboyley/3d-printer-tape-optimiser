import { beforeAll, describe, expect, it } from 'vitest';
import { measureGrid } from '../../application/measure-grid.ts';
import { createHarness } from '../../application/testing/harness.ts';
import { createSession, type SessionState } from '../../domain/session/state.ts';
import { planStatusOf } from './plan-status.ts';

const calm = { failure: '', stripsChanged: false };
const failed = { failure: 'out of memory', stripsChanged: true };
const changed = { failure: '', stripsChanged: true };

let planned: SessionState;
/** A setting of the plan has changed, and the new plan is not there yet. */
let stale: SessionState;
/** Measured, and no plan yet. */
let unplanned: SessionState;

beforeAll(async () => {
	const { context } = createHarness();
	await measureGrid(context);
	await context.planning.settled();
	planned = context.store.state;
	stale = { ...planned, settings: { ...planned.settings, maxLayers: 1 } };
	unplanned = { ...planned, planned: [], planSummary: null };
});

describe('the state of the plan', () => {
	it.each([
		['none without a measurement', () => createSession(), failed, 'none', false],
		['being made for a new measurement', () => unplanned, calm, 'making', false],
		[
			'being made again with no strip to replace',
			() => ({ ...stale, planned: [] }),
			calm,
			'making',
			false
		],
		['outdated while strips are replaced', () => stale, changed, 'outdated', true],
		['failed without a plan', () => unplanned, failed, 'failed', false],
		['failed with an outdated plan', () => stale, failed, 'failed', true],
		['one whose strips have changed', () => planned, changed, 'changed', false],
		['current', () => planned, calm, 'current', false]
	])('is %s', (_, session, planner, state, outdated) => {
		expect(planStatusOf(session(), planner)).toEqual({
			state,
			outdated,
			failure: state === 'failed' ? 'out of memory' : ''
		});
	});
});
