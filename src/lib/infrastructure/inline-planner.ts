/** @module {@link PlannerPort} on the calling thread, for tests and scripts. */
import type { PlannerPort } from '../application/ports/planner-port.ts';
import { planStrips } from '../domain/planner.ts';

export const inlinePlanner: PlannerPort = {
	async plan({ points, heights, existing, options }) {
		return planStrips(points, heights, existing, options);
	}
};
