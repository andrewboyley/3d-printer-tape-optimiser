/**
 * Which part captures the gain, run to completion (no clock, so deterministic), and what it costs in
 * time. `node .../run.ts ablate <outDir> <shard> <shards>`
 */
import assert from 'node:assert';
import { appendFileSync } from 'node:fs';
import { CASES, evaluate, loadCase, Problem, cpuMs } from './problem.ts';
import { annealing, fastPlanner, localSearch, State, type Moves } from './search.ts';

const [out, shard, shards] = process.argv.slice(3);
const none: Moves = { pair: 0, neighbour: false, ruin: false };
const local = (moves: Moves) => (p: Problem) => {
	const s = fastPlanner(p);
	localSearch(s, () => {}, Infinity, moves);
	return s;
};
const VARIANTS: Record<string, (p: Problem) => State> = {
	planner: fastPlanner,
	converge: local(none),
	ruin: local({ ...none, ruin: true }),
	neighbour: local({ ...none, neighbour: true }),
	pair10: local({ ...none, pair: 10 }),
	ruinPair10: local({ pair: 10, neighbour: false, ruin: true }),
	all: local({ pair: 30, neighbour: true, ruin: true }),
	...Object.fromEntries(
		[100_000, 400_000, 1_600_000].map((iterations) => [
			`anneal${iterations / 1000}k`,
			(p: Problem) => {
				let best = fastPlanner(p);
				annealing(best, (s) => (best = s.clone()), Infinity, 1, undefined, iterations);
				return best;
			}
		])
	)
};

for (const [i, name] of CASES.entries()) {
	if (i % Number(shards) !== Number(shard)) continue;
	const data = loadCase(name);
	const p = new Problem(data.grid, data.heights);
	for (const [variant, run] of Object.entries(VARIANTS)) {
		const start = cpuMs();
		const state = run(p);
		const t = (cpuMs() - start) / 1000;
		const result = evaluate(
			p,
			data.heights,
			state.chosen.map((j) => p.strips[j])
		);
		assert(result.feasible, `${name} ${variant}: infeasible`);
		assert(Math.abs(result.J - state.value) < 1e-8, `${name} ${variant}: objective differs`);
		appendFileSync(
			`${out}/ablate${shard}.out`,
			JSON.stringify({ case: name, variant, t, ...result }) + '\n'
		);
	}
}
