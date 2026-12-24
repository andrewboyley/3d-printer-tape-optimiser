import { describe, expect, it } from 'vitest';
import type { PlanRequest } from '../domain/session/fitting.ts';
import { WorkerPlanner } from './worker-planner.ts';

const request = {} as PlanRequest;

function fakeWorkers() {
	const workers: (Worker & { terminated: boolean })[] = [];
	const start = () => {
		const worker = {
			terminated: false,
			postMessage: () => {},
			terminate: () => (worker.terminated = true)
		} as unknown as Worker & { terminated: boolean };
		workers.push(worker);
		return worker;
	};
	return { workers, planner: new WorkerPlanner(start) };
}

describe('WorkerPlanner', () => {
	it('keeps one worker and answers with what it sends back', async () => {
		const { workers, planner } = fakeWorkers();
		for (const plan of ['first', 'second']) {
			const answer = planner.plan(request);
			workers[0].onmessage!({ data: plan } as MessageEvent);
			await expect(answer).resolves.toBe(plan);
		}
		expect(workers).toHaveLength(1);
	});

	it('fails when the worker does, and starts another next time', async () => {
		const { workers, planner } = fakeWorkers();
		const answer = planner.plan(request);
		workers[0].onerror!(new Event('error') as ErrorEvent);
		await expect(answer).rejects.toThrow('planning worker failed');
		expect(workers[0].terminated).toBe(true);
		void planner.plan(request);
		expect(workers).toHaveLength(2);
	});
});
