/**
 * Heuristics against SCIP on the coarse dictionaries (full roll width only, 60/40/20 mm steps).
 * `node .../run.ts gap <dir with exact*.jsonl>` prints one JSON line per instance.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { evaluate, loadCase, OPTIONS, Problem, cpuMs } from './problem.ts';
import { fastPlanner, localSearch, neighbourhoodSearch, State } from './search.ts';

const [dir] = process.argv.slice(3);
const exact = readdirSync(dir)
	.filter((f) => f.startsWith('exact'))
	.flatMap((f) => readFileSync(`${dir}/${f}`, 'utf8').trim().split('\n'))
	.map((line) => JSON.parse(line));

for (const row of exact) {
	const [, step, name] = /coarse(\d+)-(.*)\.json/.exec(row.file)!;
	const data = loadCase(name);
	const p = new Problem(
		data.grid,
		data.heights,
		{ ...OPTIONS, step: Number(step) },
		[],
		(s) => s.stripWidth === OPTIONS.rollWidth
	);
	const value = (chosen: readonly number[]) =>
		evaluate(
			p,
			data.heights,
			chosen.map((j) => p.strips[j])
		).J;
	const run = (search: (report: (s: State) => void) => void) => {
		let best = Infinity;
		search((s) => (best = Math.min(best, value(s.chosen))));
		return best;
	};
	const planner = value(fastPlanner(p).chosen);
	const local = run((r) => localSearch(fastPlanner(p), r, cpuMs() + 5000));
	const lns = run((r) => neighbourhoodSearch(fastPlanner(p), r, cpuMs() + 5000, 1, 3000));
	console.log(
		JSON.stringify({
			file: row.file,
			step: Number(step),
			case: name,
			status: row.status,
			bound: row.bound,
			// SCIP's plan, recomputed with the app's model.
			scip: row.strips ? value(row.strips) : null,
			planner,
			local,
			lns
		})
	);
}
