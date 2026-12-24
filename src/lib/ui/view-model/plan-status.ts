/**
 * @module Which state the plan is in. Every view and the step tracker read it here, so that they
 * agree on what comes first.
 */
import type { AutoPlanner } from '../../application/auto-plan.ts';
import { planDue } from '../../domain/session/fitting.ts';
import { hasMeasurement, type SessionState } from '../../domain/session/state.ts';

/** What the planner knows that the session does not. */
export type PlannerFacts = Pick<AutoPlanner, 'failure' | 'stripsChanged'>;

/** The state of the plan on screen. */
export interface PlanStatus {
	/**
	 * `'making'`: a plan is due and no planned strip is on screen. `'outdated'`: one is due and the
	 * planned strips on screen are about to be replaced. `'changed'`: the plan replaced strips the
	 * user may have cut.
	 */
	state: 'none' | 'making' | 'failed' | 'outdated' | 'changed' | 'current';
	/** The planned strips on screen are old, so not to be stuck on; also after a failure. */
	outdated: boolean;
	/** Why planning failed, `''` if it did not. */
	failure: string;
}

/**
 * @param session - Session.
 * @param planner - Failure and replaced strips; none of either by default.
 * @returns The state of the plan.
 */
export function planStatusOf(
	session: SessionState,
	{ failure, stripsChanged }: PlannerFacts = { failure: '', stripsChanged: false }
): PlanStatus {
	if (!hasMeasurement(session)) return { state: 'none', outdated: false, failure: '' };
	const due = planDue(session);
	const outdated = due && session.planned.length > 0;
	if (failure) return { state: 'failed', outdated, failure };
	const state = outdated ? 'outdated' : due ? 'making' : stripsChanged ? 'changed' : 'current';
	return { state, outdated, failure: '' };
}
