/**
 * Does the planner still choose exactly the strips of another version of it, and how long do both
 * take? Put the other version next to planner.ts, e.g.
 * `git show <rev>:src/lib/domain/planner.ts > src/lib/domain/planner.old.ts`, then
 * `node docs/research/optimiser/run.ts same`.
 */
import { isDeepStrictEqual } from 'node:util';
import { planStrips, type PlanOptions } from '../../../src/lib/domain/planner.ts';
import { latticeGrid } from '../../../src/lib/domain/sampling.ts';
import { BEDS, CASES, loadCase, normal, OPTIONS, rng } from './problem.ts';

const old: { planStrips: typeof planStrips } = await import(
	/* @vite-ignore */ '../../../src/lib/domain/planner.old.ts'
);

type Job = [ReturnType<typeof loadCase>['grid'], number[], object[], PlanOptions];
const jobs: Job[] = [];
const PRICES = [
	{ tapeCost: 10, pieceCost: 0 },
	{ tapeCost: 0, pieceCost: 0 },
	{ tapeCost: 10, pieceCost: 5 }
];
for (const freedom of ['offset-and-tilt', 'offset'] as const)
	for (const prices of PRICES)
		for (const allowHalfWidth of [true, false]) {
			const options = { ...OPTIONS, ...prices, freedom, allowHalfWidth };
			for (const name of CASES) {
				const { grid, heights } = loadCase(name);
				jobs.push([grid, heights, [], options]);
			}
			// Tape already on the bed, a bed and grid that are not square, and noise-free symmetry.
			const existing = [
				{ x0: 0, x1: 48, y0: 0, y1: 230 },
				{ x0: 90, x1: 138, y0: 40, y1: 190 }
			];
			const wide = latticeGrid({ x0: 5, x1: 345, y0: 7, y1: 203 }, 15, 9);
			const random = rng(5);
			for (const bed of Object.keys(BEDS)) {
				const { grid, heights } = loadCase(`${bed}-12-4`);
				jobs.push([grid, heights, existing, options]);
				jobs.push([grid, grid.points.map(([x, y]) => BEDS[bed](x, y)), [], options]);
				jobs.push([
					wide,
					wide.points.map(([x, y]) => BEDS[bed](x, y) + 0.003 * normal(random)),
					existing,
					{ ...options, bedWidth: 350, bedDepth: 210, region: wide }
				]);
			}
		}

let different = 0;
const times: number[][] = [[], []];
for (const [grid, heights, existing, options] of jobs) {
	const [before, after] = [old.planStrips, planStrips].map((plan, i) => {
		const start = performance.now();
		const result = plan(grid.points, heights, existing as never, options);
		times[i].push(performance.now() - start);
		return result;
	});
	if (!isDeepStrictEqual(before, after)) different++;
}
console.log(`${jobs.length} plans compared, ${different} differ`);
for (const [i, name] of ['before', 'after'].entries()) {
	const sorted = times[i].sort((a, b) => a - b);
	console.log(
		`${name}: median ${sorted[sorted.length >> 1].toFixed(0)} ms, worst ${sorted.at(-1)!.toFixed(0)} ms`
	);
}
