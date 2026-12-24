/**
 * How many strips to stick before measuring again. `node .../run.ts batch <outDir> <shard> <shards>`
 * A strip is a stack of identical layers, as the app counts them. The fit is the app's pulled fit with limits.
 */
import { appendFileSync } from 'node:fs';
import { fitTapeModel, type FitRound } from '../../../src/lib/domain/fit.ts';
import { predictedRise } from '../../../src/lib/domain/tape-model.ts';
import type { Rect, Strip, TapeModel } from '../../../src/lib/domain/types.ts';
import { judge, misplace } from './judge.ts';
import { area, BEDS, loadCase, normal, OPTIONS, Problem, rng } from './problem.ts';
import { fastPlanner } from './search.ts';

const [out, shard, shards] = process.argv.slice(3);
const PRIOR = { height: 0.05, bridgingLength: 30, heightSpread: 0.25, lengthSpread: 0.3 };
const key = (s: Rect) => [s.x0, s.x1, s.y0, s.y1].join();
const believable = (m: TapeModel) =>
	m.height >= 0.025 && m.height <= 0.08 && m.bridgingLength >= 15 && m.bridgingLength <= 60;
let job = 0;
for (const bed of Object.keys(BEDS))
	for (let world = 1; world <= 24; world++) {
		if (job++ % Number(shards) !== Number(shard)) continue;
		const data = loadCase(`${bed}-12-${world}`);
		const random = rng(9000 + job);
		const truth: TapeModel = {
			height: OPTIONS.height * (0.6 + 0.8 * random()),
			bridgingLength: OPTIONS.bridgingLength * (0.6 + 0.8 * random())
		};
		const seed = Math.floor(random() * 1e9);
		for (const first of [1, 2, 3, 4, 5, 6, 8, 99]) {
			const noise = rng(seed);
			const placement = rng(seed + 1);
			const intended: Strip[] = [];
			const actual: Rect[] = [];
			const rounds: FitRound[] = [];
			let model: TapeModel = OPTIONS;
			let heights = data.heights;
			let firstError = NaN;
			let total = 0;
			for (const batch of [first, 99, 99]) {
				const p = new Problem(data.grid, heights, { ...OPTIONS, ...model }, intended);
				const all = fastPlanner(p)
					.chosen.map((j) => p.strips[j])
					.sort((a, b) => area(b) - area(a));
				const keys = [...new Set(all.map(key))];
				if (!rounds.length) total = keys.length;
				const now = new Set(keys.slice(0, batch));
				const added = all.filter((s) => now.has(key(s)));
				if (!added.length) break;
				for (const k of now) {
					const stack = added.filter((s) => key(s) === k);
					intended.push(...stack);
					actual.push(...misplace(stack, placement));
				}
				const next = data.grid.points.map(
					([x, y]) =>
						BEDS[bed](x, y) + predictedRise(actual, [x, y], truth) + OPTIONS.noise * normal(noise)
				);
				const before = heights;
				rounds.push({ points: data.grid.points, rise: next.map((z, k) => z - before[k]), added });
				heights = next;
				const fit = fitTapeModel(rounds, undefined, PRIOR);
				if (fit && believable(fit)) model = fit;
				if (rounds.length === 1) firstError = Math.abs(model.height / truth.height - 1);
			}
			const q = judge(bed, actual, truth.height, truth.bridgingLength);
			appendFileSync(
				`${out}/batch${shard}.out`,
				JSON.stringify({
					case: `${bed}-${world}`,
					first,
					total,
					rms: q.rms,
					firstError,
					layers: intended.length,
					measurements: rounds.length + 1
				}) + '\n'
			);
		}
	}
