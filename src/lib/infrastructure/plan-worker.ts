/** @module The web worker of {@link WorkerPlanner}: one request in, one plan out. */
import { planStrips } from '../domain/planner.ts';
import type { PlanRequest } from '../domain/session/fitting.ts';

self.onmessage = ({ data }: MessageEvent<PlanRequest>) => {
	const { points, heights, existing, options } = data;
	self.postMessage(planStrips(points, heights, existing, options));
};
