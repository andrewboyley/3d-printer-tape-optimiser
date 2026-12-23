/**
 * Do better-on-paper plans stay better when the tape is not what the model says?
 * `node .../run.ts robust <dir with benchmark shards> <shard> <shards>`
 * Every plan is judged on the noise-free surface on a 5 mm grid, with the true h and ℓ off and each
 * strip placed 2-3 mm wrong. The same draws are used for every method.
 */
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import type { Rect } from '../../../src/lib/domain/types.ts';
import { judge, misplace } from './judge.ts';
import { CASES, loadCase, OPTIONS, RobustProblem, rng, cpuMs } from './problem.ts';
import { fastPlanner, neighbourhoodSearch, State } from './search.ts';

const [dir, shard, shards] = process.argv.slice(3);
const rows = readdirSync(dir)
	.filter((f) => f.endsWith('.jsonl') && f.startsWith('shard'))
	.flatMap((f) => readFileSync(`${dir}/${f}`, 'utf8').trim().split('\n'))
	.map((line) => JSON.parse(line));

/** Tape truth relative to the guess: [h factor, ℓ factor]. */
const WORLDS: Record<string, [number, number][]> = {
	exact: [[1, 1]],
	off30: [
		[0.7, 0.7],
		[0.7, 1.3],
		[1.3, 0.7],
		[1.3, 1.3]
	],
	off50: [
		[0.5, 0.5],
		[0.5, 1.5],
		[1.5, 0.5],
		[1.5, 1.5]
	]
};

const names = CASES.filter((c) => c.split('-')[1] === '12' || c.endsWith('-1'));
for (const [i, name] of names.entries()) {
	if (i % Number(shards) !== Number(shard)) continue;
	const data = loadCase(name);
	const found = rows.filter((r) => r.case === name);
	const plans: Record<string, Rect[]> = {};
	for (const r of found)
		if (r.method === 'none' || r.method === 'planner') plans[r.method] = r.strips;
		else if (r.budget === 30) plans[r.method] = r.strips;
	// A search that never beat its starting plan records nothing: that is the planner's plan.
	for (const method of ['local', 'beam', 'multistart', 'lns', 'anneal', 'relax', 'peak1', 'peak8'])
		plans[method] ??= plans.planner;
	const best = found
		.filter((r) => r.strips && r.method !== 'planner' && !r.method.startsWith('peak'))
		.reduce((a, b) => (a.J < b.J ? a : b));
	plans.best = best.strips;
	// Robust formulation: expected squared error over h and ℓ each at 70, 100 and 130%.
	const p = new RobustProblem(data.grid, data.heights);
	let robust: State = fastPlanner(p);
	neighbourhoodSearch(robust, (s) => (robust = s.clone()), cpuMs() + 60_000, 1, 600);
	plans.robust = robust.chosen.map((j) => p.strips[j]);

	for (const [world, factors] of Object.entries(WORLDS)) {
		const placements = world === 'exact' ? [false, true] : [true];
		for (const placed of placements) {
			const sums: Record<string, { rms: number; pv: number; runs: number }> = {};
			const random = rng(99 + i);
			for (const [h, l] of factors)
				for (let draw = 0; draw < (placed ? 4 : 1); draw++) {
					const seed = Math.floor(random() * 1e9);
					for (const [method, strips] of Object.entries(plans)) {
						const actual = placed ? misplace(strips, rng(seed)) : strips;
						const q = judge(
							name.split('-')[0],
							actual,
							OPTIONS.height * h,
							OPTIONS.bridgingLength * l
						);
						const s = (sums[method] ??= { rms: 0, pv: 0, runs: 0 });
						s.rms += q.rms;
						s.pv += q.pv;
						s.runs++;
					}
				}
			const label = world === 'exact' && placed ? 'placement' : world;
			for (const [method, s] of Object.entries(sums))
				appendFileSync(
					`${dir}/robust${shard}.out`,
					JSON.stringify({
						case: name,
						world: label,
						method,
						rms: s.rms / s.runs,
						pv: s.pv / s.runs,
						strips: plans[method].length
					}) + '\n'
				);
		}
	}
}
