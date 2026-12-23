/**
 * "Optimise harder" against "measure again and re-plan". `node .../run.ts loop <outDir> <shard> <shards>`
 * The tape truth is off by up to ±40%, strips are placed 2.5 mm (sd) wrong, the probe has noise.
 */
import { appendFileSync } from 'node:fs';
import { fitTapeModel, type FitRound } from '../../../src/lib/domain/fit.ts';
import { predictedRise } from '../../../src/lib/domain/tape-model.ts';
import type { Rect, Strip, TapeModel } from '../../../src/lib/domain/types.ts';
import { BEDS, loadCase, normal, OPTIONS, Problem, rng, area, cpuMs } from './problem.ts';
import { judge, misplace } from './judge.ts';
import { fastPlanner, neighbourhoodSearch, State } from './search.ts';

const [out, shard, shards] = process.argv.slice(3);

type Planner = (p: Problem) => State;
const PLANNERS: Record<string, Planner> = {
	planner: fastPlanner,
	lns: (p) => {
		let best = fastPlanner(p);
		neighbourhoodSearch(best, (s) => (best = s.clone()), cpuMs() + 20_000, 1, 600);
		return best;
	}
};
/** How many strips are placed before the next measurement, per round; the last entry repeats. */
const SCHEDULES: Record<string, number[]> = {
	once: [25],
	verify: [25, 25],
	staged: [2, 4, 25, 25]
};

let job = 0;
for (const bed of Object.keys(BEDS))
	for (let world = 1; world <= 4; world++) {
		if (job++ % Number(shards) !== Number(shard)) continue;
		const data = loadCase(`${bed}-12-${world}`);
		const random = rng(7000 + job);
		const truth: TapeModel = {
			height: OPTIONS.height * (0.6 + 0.8 * random()),
			bridgingLength: OPTIONS.bridgingLength * (0.6 + 0.8 * random())
		};
		const seed = Math.floor(random() * 1e9);
		for (const [planner, plan] of Object.entries(PLANNERS))
			for (const [schedule, batches] of Object.entries(SCHEDULES)) {
				const noise = rng(seed);
				const placement = rng(seed + 1);
				const probe = (tape: readonly Rect[]) =>
					data.grid.points.map(
						([x, y]) =>
							BEDS[bed](x, y) + predictedRise(tape, [x, y], truth) + OPTIONS.noise * normal(noise)
					);
				const intended: Strip[] = [];
				const actual: Rect[] = [];
				const rounds: FitRound[] = [];
				let model: TapeModel = OPTIONS;
				let heights = data.heights;
				let measurements = 1;
				for (const batch of batches) {
					const p = new Problem(data.grid, heights, { ...OPTIONS, ...model }, intended);
					const planned = plan(p)
						.chosen.map((j) => p.strips[j])
						.sort((a, b) => area(b) - area(a))
						.slice(0, batch);
					if (!planned.length) break;
					intended.push(...planned);
					actual.push(...misplace(planned, placement));
					if (schedule === 'once') break;
					const next = probe(actual);
					rounds.push({
						points: data.grid.points,
						rise: next.map((z, i) => z - heights[i]),
						added: planned
					});
					heights = next;
					measurements++;
					const fitted = fitTapeModel(rounds);
					if (fitted && fitted.height > 0.005 && fitted.height < 1) model = fitted;
				}
				const q = judge(bed, actual, truth.height, truth.bridgingLength);
				appendFileSync(
					`${out}/loop${shard}.out`,
					JSON.stringify({
						bed,
						world,
						planner,
						schedule,
						rms: q.rms,
						pv: q.pv,
						strips: intended.length,
						measurements,
						fittedH: model.height / truth.height
					}) + '\n'
				);
			}
	}
