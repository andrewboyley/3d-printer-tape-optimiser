/** @module {@link PlannerPort} on the calling thread, for tests. */
import type { PlannerPort } from '../application/ports/planner-port.ts';
import { planOf } from '../domain/session/fitting.ts';

export const inlinePlanner: PlannerPort = {
	async plan(request) {
		return planOf(request);
	}
};
