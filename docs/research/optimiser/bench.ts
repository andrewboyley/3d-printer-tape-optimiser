/** `node docs/research/optimiser/run.ts bench <shard> <shards> <outDir> [seconds] [long]` */
import { appendFileSync, mkdirSync } from 'node:fs';
import { planStrips } from '../../../src/lib/domain/planner.ts';
import { CASES, evaluate, loadCase, OPTIONS, Problem, cpuMs } from './problem.ts';
import {
	annealing,
	beamSearch,
	fastPlanner,
	localSearch,
	multiStart,
	neighbourhoodSearch,
	relaxAndRound,
	State,
	withPeak,
	type Report
} from './search.ts';

const [shard, shards, out, seconds = '30', long] = process.argv.slice(3);

export const METHODS: Record<string, (p: Problem, report: Report, deadline: number) => void> = {
	local: (p, r, d) => localSearch(fastPlanner(p), r, d),
	beam: (p, r, d) => beamSearch(p, r, d),
	multistart: (p, r, d) => multiStart(p, r, d),
	lns: (p, r, d) => neighbourhoodSearch(fastPlanner(p), r, d),
	anneal: (p, r, d) => annealing(fastPlanner(p), r, d),
	relax: (p, r, d) => relaxAndRound(p, r, d),
	peak1: (p, r, d) => annealing(fastPlanner(p), r, d, 1, withPeak(1)),
	peak8: (p, r, d) => annealing(fastPlanner(p), r, d, 1, withPeak(8))
};

mkdirSync(out, { recursive: true });
const cases = long ? CASES.filter((c) => c.endsWith('-1')) : CASES;
const methods: typeof METHODS = long
	? Object.fromEntries(
			[1, 2].flatMap((seed) => [
				[`long-lns-${seed}`, (p, r, d) => neighbourhoodSearch(fastPlanner(p), r, d, seed + 10)],
				[`long-anneal-${seed}`, (p, r, d) => annealing(fastPlanner(p), r, d, seed + 10)]
			])
		)
	: METHODS;
const jobs = cases.flatMap((name) => Object.keys(methods).map((method) => ({ name, method })));

for (const [i, { name, method }] of jobs.entries()) {
	if (i % Number(shards) !== Number(shard)) continue;
	const data = loadCase(name);
	const p = new Problem(data.grid, data.heights);
	const write = (row: object) =>
		appendFileSync(`${out}/shard${shard}.jsonl`, JSON.stringify({ case: name, ...row }) + '\n');
	const plan = (strips: readonly number[]) => ({
		strips: strips.map((j) => p.strips[j]),
		...evaluate(
			p,
			data.heights,
			strips.map((j) => p.strips[j])
		)
	});
	if (method === Object.keys(methods)[0] && !long) {
		let start = cpuMs();
		const app = planStrips(data.grid.points, data.heights, [], OPTIONS);
		const appTime = (cpuMs() - start) / 1000;
		start = cpuMs();
		const fast = fastPlanner(p);
		const fastTime = (cpuMs() - start) / 1000;
		const same =
			JSON.stringify(app.strips.map((s) => p.find(s)).sort()) ===
			JSON.stringify([...fast.chosen].sort());
		write({
			method: 'planner',
			t: appTime,
			...evaluate(p, data.heights, app.strips),
			strips: app.strips
		});
		write({ method: 'fastPlanner', t: fastTime, same, ...plan(fast.chosen) });
		write({ method: 'none', t: 0, ...plan([]) });
	}
	const trace: { t: number; chosen: number[]; value: number }[] = [];
	const start = cpuMs();
	methods[method](
		p,
		(s: State) =>
			trace.push({ t: (cpuMs() - start) / 1000, chosen: [...s.chosen], value: s.value }),
		start + Number(seconds) * 1000
	);
	const total = (cpuMs() - start) / 1000;
	for (const budget of [1, 5, 30, Number(seconds)].filter(
		(b, k, a) => b <= Number(seconds) && a.indexOf(b) === k
	)) {
		const found = trace.filter((e) => e.t <= budget).at(-1);
		if (!found) continue;
		const result = plan(found.chosen);
		write({ method, budget, found: found.t, total, tracked: found.value, ...result });
	}
}
