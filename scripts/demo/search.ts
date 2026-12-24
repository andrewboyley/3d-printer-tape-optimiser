/**
 * @module Runs the app's planner and notes what its search does, without changing the planner: the
 * module is loaded with its search class exported as well, and that class's methods are wrapped.
 */
import { runnerImport } from 'vite';
import { flatness } from '../../src/lib/domain/plane.ts';
import type { PlanOptions } from '../../src/lib/domain/planner.ts';
import type { Point, Rect, Strip } from '../../src/lib/domain/types.ts';

/** Candidates kept from each round, evenly spread over the list, to draw as "tried". */
const SAMPLE = 14;

interface Chosen {
	candidate: { strip: Required<Strip>; cells: number[] };
}

/** The parts of the planner's private `StripSearch` that are watched. */
interface Search {
	chosen: Chosen[];
	residual: Float64Array;
	candidates: Chosen['candidate'][];
	coverage: { hasRoomFor(cells: number[]): boolean };
	estimate(limit: number): { estimates: Float64Array };
	best(minimumGain: number): unknown;
	apply(candidate: Chosen['candidate']): Chosen;
	swap(index: number): boolean;
}

/** A change the search made, with the predicted flatness after it. */
export interface Step {
	kind: 'add' | 'swap' | 'drop';
	/** Strips chosen after this step. */
	chosen: Rect[];
	/** Predicted peak to valley at the probed points, mm. */
	gap: number;
	/** Some of the candidates scored in the search that led here. */
	tried: Rect[];
}

const rect = ({ x0, x1, y0, y1 }: Rect): Rect => ({ x0, x1, y0, y1 });

export async function tracePlan(
	points: readonly Point[],
	heights: readonly number[],
	options: PlanOptions
) {
	const { module } = await runnerImport<
		typeof import('../../src/lib/domain/planner.ts') & { StripSearch: { prototype: Search } }
	>('./src/lib/domain/planner.ts', {
		plugins: [
			{
				name: 'export-strip-search',
				transform: (code, id) =>
					id.endsWith('/domain/planner.ts') ? `${code}\nexport { StripSearch };` : null
			}
		]
	});
	const prototype = module.StripSearch.prototype;
	const { best, apply, swap } = prototype;
	const steps: Step[] = [];
	let searches = 0;
	let tried: Rect[] = [];
	let swapping = false;
	const note = (search: Search, kind: Step['kind'], chosen: Chosen[]) =>
		steps.push({
			kind,
			chosen: chosen.map((each) => rect(each.candidate.strip)),
			gap: flatness(search.residual).pv,
			tried
		});

	// Every search scores every candidate; keep a few that there was room for.
	prototype.best = function (this: Search, minimumGain) {
		searches++;
		const usable = this.candidates.filter((c) => this.coverage.hasRoomFor(c.cells));
		tried = Array.from({ length: SAMPLE }, (_, i) =>
			rect(usable[Math.floor(((i + 0.5) * usable.length) / SAMPLE)].strip)
		);
		return best.call(this, minimumGain);
	};
	prototype.apply = function (this: Search, candidate) {
		const chosen = apply.call(this, candidate);
		if (!swapping) note(this, 'add', [...this.chosen, chosen]);
		return chosen;
	};
	prototype.swap = function (this: Search, index) {
		swapping = true;
		const before = this.chosen.length;
		const changed = swap.call(this, index);
		swapping = false;
		if (changed) note(this, this.chosen.length < before ? 'drop' : 'swap', this.chosen);
		return changed;
	};

	const plan = module.planStrips(points, heights, [], options);
	return { plan, steps, searches, candidates: plan.candidateCount };
}
