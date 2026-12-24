/** @module Where plans are worked out, so that it need not be on the page's thread. */
import type { Plan } from '../../domain/planner.ts';
import type { PlanRequest } from '../../domain/session/fitting.ts';

/** Runs the planner. */
export interface PlannerPort {
	/**
	 * @param request - What to plan from. One request at a time.
	 * @returns The plan.
	 * @throws If it cannot be worked out here.
	 */
	plan(request: PlanRequest): Promise<Plan>;
}
