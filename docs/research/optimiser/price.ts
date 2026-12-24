/**
 * Is robust planning more than a higher tape price, and does either help once the bed is measured
 * again after four strips? `node .../run.ts price <outDir> <shard> <shards>`
 * All variants use the planner's own greedy-and-swap search. Judged like robust.ts and loop.ts.
 */
import { appendFileSync } from 'node:fs';
import { fitTapeModel, type FitRound } from '../../../src/lib/domain/fit.ts';
import { predictedRise } from '../../../src/lib/domain/tape-model.ts';
import type { Rect, Strip, TapeModel } from '../../../src/lib/domain/types.ts';
import { judge, misplace } from './judge.ts';
import {
	area,
	BEDS,
	CASES,
	cpuMs,
	loadCase,
	normal,
	OPTIONS,
	Problem,
	rng,
	RobustProblem
} from './problem.ts';
import { fastPlanner } from './search.ts';

const [out, shard, shards] = process.argv.slice(3);
const mine = (i: number) => i % Number(shards) === Number(shard);
const write = (row: object) =>
	appendFileSync(`${out}/price${shard}.out`, JSON.stringify(row) + '\n');

type Case = Pick<ReturnType<typeof loadCase>, 'grid' | 'heights'>;
const FIRST: Record<string, (data: Case) => Problem> = {
	...Object.fromEntries(
		[10, 20, 40, 80, 160].map((tapeCost) => [
			`price${tapeCost}`,
			({ grid, heights }: Case) => new Problem(grid, heights, { ...OPTIONS, tapeCost })
		])
	),
	robust: ({ grid, heights }) => new RobustProblem(grid, heights)
};
const plan = (p: Problem): Strip[] => fastPlanner(p).chosen.map((j) => p.strips[j]);

const names = CASES.filter((c) => c.split('-')[1] === '12' || c.endsWith('-1'));
for (const [i, name] of names.entries()) {
	if (!mine(i)) continue;
	const data = loadCase(name);
	for (const [variant, problem] of Object.entries(FIRST)) {
		const start = cpuMs();
		const strips = plan(problem(data));
		const seconds = (cpuMs() - start) / 1000;
		for (const off of [0, 0.3, 0.5]) {
			const random = rng(99 + i);
			let sum = 0;
			let runs = 0;
			for (const h of off ? [1 - off, 1 + off] : [1])
				for (const l of off ? [1 - off, 1 + off] : [1])
					for (let draw = 0; draw < 4; draw++, runs++)
						sum += judge(
							data.bed,
							misplace(strips, rng(Math.floor(random() * 1e9))),
							OPTIONS.height * h,
							OPTIONS.bridgingLength * l
						).rms;
			write({
				test: `off${off * 100}`,
				case: name,
				variant,
				rms: sum / runs,
				strips: strips.length,
				tape: strips.reduce((t, s) => t + area(s), 0),
				seconds
			});
		}
	}
}

/** Four strips, measure, refit, then the usual planner for the rest and one more round. */
let job = 0;
for (const bed of Object.keys(BEDS))
	for (let world = 1; world <= 8; world++) {
		if (!mine(job++)) continue;
		const data = loadCase(`${bed}-12-${world}`);
		const random = rng(7000 + job);
		const truth: TapeModel = {
			height: OPTIONS.height * (0.6 + 0.8 * random()),
			bridgingLength: OPTIONS.bridgingLength * (0.6 + 0.8 * random())
		};
		const seed = Math.floor(random() * 1e9);
		for (const [variant, problem] of Object.entries(FIRST)) {
			const noise = rng(seed);
			const placement = rng(seed + 1);
			const intended: Strip[] = [];
			const actual: Rect[] = [];
			const rounds: FitRound[] = [];
			let model: TapeModel = OPTIONS;
			let heights = data.heights;
			let afterFour = 0;
			for (const batch of [4, 25, 25]) {
				const p = rounds.length
					? new Problem(data.grid, heights, { ...OPTIONS, ...model }, intended)
					: problem(data);
				const added = plan(p)
					.sort((a, b) => area(b) - area(a))
					.slice(0, batch);
				if (!added.length) break;
				intended.push(...added);
				actual.push(...misplace(added, placement));
				if (!rounds.length) afterFour = judge(bed, actual, truth.height, truth.bridgingLength).rms;
				const next = data.grid.points.map(
					([x, y]) =>
						BEDS[bed](x, y) + predictedRise(actual, [x, y], truth) + OPTIONS.noise * normal(noise)
				);
				const before = heights;
				rounds.push({ points: data.grid.points, rise: next.map((z, k) => z - before[k]), added });
				heights = next;
				const fitted = fitTapeModel(rounds);
				if (fitted && fitted.height > 0.005 && fitted.height < 1) model = fitted;
			}
			write({
				test: 'four-first',
				case: `${bed}-${world}`,
				variant,
				rms: judge(bed, actual, truth.height, truth.bridgingLength).rms,
				afterFour,
				strips: intended.length,
				tape: intended.reduce((t, s) => t + area(s), 0)
			});
		}
	}
