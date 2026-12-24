/** @module The web worker of {@link WorkerPlanner}: one request in, one plan out. */
import { planOf, type PlanRequest } from '../domain/session/fitting.ts';

self.onmessage = ({ data }: MessageEvent<PlanRequest>) => self.postMessage(planOf(data));
