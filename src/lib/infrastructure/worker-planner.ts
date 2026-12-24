/** @module {@link PlannerPort} in a web worker, so that the page stays responsive. */
import type { PlannerPort } from '../application/ports/planner-port.ts';
import type { Plan } from '../domain/planner.ts';
import type { PlanRequest } from '../domain/session/fitting.ts';

const startWorker = () =>
	new Worker(new URL('./plan-worker.ts', import.meta.url), { type: 'module' });

/** Plans in one worker, started when first needed and again after it has failed. */
export class WorkerPlanner implements PlannerPort {
	private worker: Worker | null = null;

	/** @param start - Makes the worker. */
	constructor(private readonly start: () => Worker = startWorker) {}

	plan(request: PlanRequest): Promise<Plan> {
		return new Promise((resolve, reject) => {
			const worker = (this.worker ??= this.start());
			const fail = () => {
				worker.terminate();
				this.worker = null;
				reject(new Error('the planning worker failed'));
			};
			worker.onmessage = ({ data }: MessageEvent<Plan>) => resolve(data);
			worker.onerror = (event) => {
				// Handled here, so it must not also count as an error of the page.
				event.preventDefault();
				fail();
			};
			worker.onmessageerror = fail;
			worker.postMessage(request);
		});
	}
}
