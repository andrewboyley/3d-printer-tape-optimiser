/** The search methods. All use the same candidates, constraints and objective (see Problem). */
import { MAX_STRIPS, OPTIONS, rng, type Problem, cpuMs } from './problem.ts';

const EPS = 1e-12;

/** A plan under construction, with its residual and layer counts kept up to date. */
export class State {
	chosen: number[] = [];
	readonly residual: Float64Array;
	readonly layers: Int16Array;
	/** Objective J of `chosen`. */
	value: number;
	private readonly scores: Float64Array;
	readonly p: Problem;

	constructor(p: Problem) {
		this.p = p;
		this.residual = p.target.slice();
		this.layers = p.baseLayers.slice();
		this.value = p.target.reduce((t, v) => t + v * v, 0);
		this.scores = new Float64Array(p.strips.length);
	}

	clone(): State {
		const s = new State(this.p);
		s.copyFrom(this);
		return s;
	}

	copyFrom(other: State): void {
		this.chosen = [...other.chosen];
		this.residual.set(other.residual);
		this.layers.set(other.layers);
		this.value = other.value;
	}

	fits(j: number): boolean {
		for (const c of this.p.cells[j]) if (this.layers[c] >= OPTIONS.maxLayers) return false;
		return true;
	}

	/** Change of J if candidate j is added. */
	delta(j: number): number {
		const { p } = this;
		return 2 * p.h * p.correlation(this.residual, j) + p.h * p.h * p.norm[j] + p.cost[j];
	}

	add(j: number): void {
		this.value += this.delta(j);
		this.p.addEffect(this.residual, j, 1);
		for (const c of this.p.cells[j]) this.layers[c]++;
		this.chosen.push(j);
	}

	removeAt(k: number): number {
		const [j] = this.chosen.splice(k, 1);
		this.p.addEffect(this.residual, j, -1);
		for (const c of this.p.cells[j]) this.layers[c]--;
		this.value -= this.delta(j);
		return j;
	}

	private score(): Float64Array {
		const { p, scores } = this;
		p.correlations(this.residual, scores);
		for (let j = 0; j < scores.length; j++)
			scores[j] = 2 * p.h * scores[j] + p.h * p.h * p.norm[j] + p.cost[j];
		return scores;
	}

	/** Best feasible addition that changes J by less than `below`, or -1. */
	best(below = 0): number {
		if (this.chosen.length >= MAX_STRIPS) return -1;
		const scores = this.score();
		let best = -1;
		for (let j = 0; j < scores.length; j++)
			if (scores[j] < below && this.fits(j)) {
				below = scores[j];
				best = j;
			}
		return best;
	}

	/** The `count` best feasible additions, best first, skipping near-copies of better ones. */
	top(count: number): number[] {
		if (this.chosen.length >= MAX_STRIPS) return [];
		const scores = this.score();
		const strips = this.p.strips;
		const found: number[] = [];
		while (found.length < count) {
			let j = -1;
			let low = Infinity;
			for (let i = 0; i < scores.length; i++)
				if (scores[i] < low) {
					low = scores[i];
					j = i;
				}
			if (j < 0) break;
			scores[j] = Infinity;
			const s = strips[j];
			const close = found.some((i) => {
				const t = strips[i];
				return (
					Math.abs(s.x0 - t.x0) <= 10 &&
					Math.abs(s.x1 - t.x1) <= 10 &&
					Math.abs(s.y0 - t.y0) <= 10 &&
					Math.abs(s.y1 - t.y1) <= 10
				);
			});
			if (!close && this.fits(j)) found.push(j);
		}
		return found;
	}

	greedy(below = 0): void {
		for (let j = this.best(below); j >= 0; j = this.best(below)) this.add(j);
	}

	/** Replace or drop one strip at a time, and add, until nothing improves J. */
	descend(deadline = Infinity): void {
		let improved = true;
		while (improved && cpuMs() < deadline) {
			improved = false;
			for (let k = 0; k < this.chosen.length; k++) {
				const before = this.value;
				const old = this.removeAt(k);
				const j = this.best(Math.min(0, before - this.value - EPS));
				if (j >= 0) {
					this.add(j);
					this.chosen.splice(k, 0, this.chosen.pop()!);
					improved ||= j !== old;
				} else if (this.value < before - EPS) {
					k--;
					improved = true;
				} else {
					this.add(old);
					this.chosen.splice(k, 0, this.chosen.pop()!);
				}
			}
			const before = this.chosen.length;
			this.greedy(-EPS);
			improved ||= this.chosen.length > before;
		}
	}
}

/** Reports a better plan; the harness records when it was found. */
export type Report = (state: State) => void;

/** (planner) The app's algorithm re-run on the fast evaluator, to measure the speed-up alone. */
export function fastPlanner(p: Problem): State {
	const s = new State(p);
	// The app requires a new strip to earn Nσ² but lets a swap keep one that no longer does.
	const extra = p.perStrip;
	s.greedy(0);
	for (let pass = 0; pass < 3; pass++) {
		let improved = false;
		for (let k = 0; k < s.chosen.length; k++) {
			const before = s.value;
			const old = s.removeAt(k);
			const without = s.value;
			const j = s.best(extra);
			const withBest = j >= 0 ? without + s.delta(j) - extra : Infinity;
			const current = before - extra;
			if (Math.min(without, withBest) >= current - EPS) {
				s.add(old);
				s.chosen.splice(k, 0, s.chosen.pop()!);
			} else {
				improved = true;
				if (j >= 0 && withBest < without) {
					s.add(j);
					s.chosen.splice(k, 0, s.chosen.pop()!);
				} else k--;
			}
		}
		const size = s.chosen.length;
		s.greedy(0);
		if (!improved && s.chosen.length === size) break;
	}
	return s;
}

/** Which compound moves {@link localSearch} may use. */
export interface Moves {
	pair: number;
	neighbour: boolean;
	ruin: boolean;
}

/** (a) Converged one-strip search, then compound moves until none of them helps. */
export function localSearch(
	start: State,
	report: Report,
	deadline: number,
	moves: Moves = { pair: 30, neighbour: true, ruin: true }
): void {
	const s = start;
	s.descend(deadline);
	report(s);
	const trial = s.clone();
	const accept = () => {
		if (trial.value >= s.value - EPS) return false;
		s.copyFrom(trial);
		report(s);
		return true;
	};
	let improved = true;
	while (improved && cpuMs() < deadline) {
		improved = false;
		// Add two, or remove one and add two: the first of the two need not look best on its own.
		for (let k = -1; moves.pair && k < s.chosen.length; k++) {
			const base = s.clone();
			if (k >= 0) base.removeAt(k);
			for (const first of base.top(moves.pair)) {
				if (cpuMs() > deadline) return;
				trial.copyFrom(base);
				trial.add(first);
				const second = trial.best();
				if (second >= 0) trial.add(second);
				if (accept()) {
					improved = true;
					break;
				}
			}
		}
		// Force one strip to a shifted or resized neighbour and let the others adapt.
		for (let k = 0; moves.neighbour && k < s.chosen.length; k++) {
			for (const variant of s.p.neighbours(s.chosen[k])) {
				if (cpuMs() > deadline) return;
				trial.copyFrom(s);
				trial.removeAt(k);
				if (!trial.fits(variant)) continue;
				trial.add(variant);
				trial.descend(deadline);
				if (accept()) {
					improved = true;
					break;
				}
			}
		}
		// Remove two overlapping or touching strips and refill.
		for (let a = 0; moves.ruin && a < s.chosen.length; a++)
			for (let b = a + 1; b < s.chosen.length; b++) {
				if (cpuMs() > deadline) return;
				const [i, j] = [s.p.strips[s.chosen[a]], s.p.strips[s.chosen[b]]];
				if (i.x0 > j.x1 || j.x0 > i.x1 || i.y0 > j.y1 || j.y0 > i.y1) continue;
				trial.copyFrom(s);
				trial.removeAt(b);
				trial.removeAt(a);
				trial.greedy();
				trial.descend(deadline);
				if (accept()) {
					improved = true;
					break;
				}
			}
	}
}

/** (b) Beam search, repeated with a wider beam while time remains. */
export function beamSearch(p: Problem, report: Report, deadline: number, maxWidth = 1024): void {
	let best = Infinity;
	for (let width = 4; width <= maxWidth; width *= 4) {
		let beam = [new State(p)];
		let champion = beam[0];
		for (let depth = 0; depth < MAX_STRIPS && beam.length; depth++) {
			const next: State[] = [];
			const seen = new Set<string>();
			for (const node of beam) {
				if (cpuMs() > deadline) return;
				for (const j of node.top(8)) {
					if (node.delta(j) >= 0) break;
					const child = node.clone();
					child.add(j);
					const id = [...child.chosen].sort((a, b) => a - b).join();
					if (!seen.has(id)) {
						seen.add(id);
						next.push(child);
					}
				}
			}
			beam = next.sort((a, b) => a.value - b.value).slice(0, width);
			if (beam[0] && beam[0].value < champion.value) champion = beam[0];
		}
		const polished = champion.clone();
		polished.descend(deadline);
		if (polished.value < best) {
			best = polished.value;
			report(polished);
		}
	}
}

/** (b) Randomised multi-start: greedy choosing among the best few, then one-strip search. */
export function multiStart(
	p: Problem,
	report: Report,
	deadline: number,
	seed = 1,
	maxStarts = Infinity,
	only?: readonly number[],
	weights?: readonly number[]
): void {
	const random = rng(seed);
	let best = Infinity;
	for (let start = 0; start < maxStarts && cpuMs() < deadline; start++) {
		const s = new State(p);
		if (only) {
			// Randomised rounding: draw strips from the relaxed solution in proportion to their weight.
			const total = weights!.reduce((t, w) => t + w, 0);
			for (let draw = 0; draw < 4 * MAX_STRIPS && s.chosen.length < MAX_STRIPS; draw++) {
				let at = random() * total;
				let i = 0;
				while (i < only.length - 1 && (at -= weights![i]) > 0) i++;
				if (s.fits(only[i]) && s.delta(only[i]) < 0) s.add(only[i]);
			}
		} else
			while (s.chosen.length < MAX_STRIPS) {
				const choices = s.top(4).filter((j) => s.delta(j) < 0);
				if (!choices.length) break;
				s.add(choices[Math.floor(random() ** 2 * choices.length)]);
			}
		s.descend(deadline);
		if (s.value < best) {
			best = s.value;
			report(s);
		}
	}
}

/** (c) Large neighbourhood search: ruin a cluster of strips, rebuild with some randomness, anneal. */
export function neighbourhoodSearch(
	start: State,
	report: Report,
	deadline: number,
	seed = 1,
	maxIterations = Infinity
): void {
	const random = rng(seed);
	const current = start.clone();
	current.descend(deadline);
	report(current);
	const trial = current.clone();
	let best = current.value;
	const bestState = current.clone();
	const temperature = current.p.perStrip;
	let stale = 0;
	for (let it = 0; it < maxIterations && cpuMs() < deadline; it++) {
		trial.copyFrom(current);
		const at = [random() * OPTIONS.bedWidth, random() * OPTIONS.bedDepth];
		const count = Math.min(trial.chosen.length, 1 + Math.floor(random() * 5));
		const distance = (j: number) => {
			const s = trial.p.strips[j];
			return Math.hypot((s.x0 + s.x1) / 2 - at[0], (s.y0 + s.y1) / 2 - at[1]) * (0.5 + random());
		};
		const doomed = trial.chosen
			.map((j, k) => [distance(j), k])
			.sort((a, b) => a[0] - b[0])
			.slice(0, count)
			.map((d) => d[1])
			.sort((a, b) => b - a);
		for (const k of doomed) trial.removeAt(k);
		const forced = trial.top(12);
		if (forced.length) trial.add(forced[Math.floor(random() * forced.length)]);
		trial.descend(deadline);
		if (trial.value < current.value - temperature * Math.log(1 - random()) * 0.3)
			current.copyFrom(trial);
		if (current.value < best - EPS) {
			best = current.value;
			bestState.copyFrom(current);
			report(current);
			stale = 0;
		} else if (++stale > 200) {
			current.copyFrom(bestState);
			stale = 0;
		}
	}
}

/**
 * (c) Plain simulated annealing on single moves: add, remove, shift, resize, jump. Cooling counts
 * iterations, not time, so the same input and iteration cap give the same plan. `score` is what is
 * minimised (J by default).
 */
export function annealing(
	start: State,
	report: Report,
	deadline: number,
	seed = 1,
	score: (s: State) => number = (s) => s.value,
	maxIterations = Infinity
): void {
	const random = rng(seed);
	const s = start.clone();
	const p = s.p;
	let current = score(s);
	let best = current;
	const hot = 2 * p.perStrip;
	const cycle = 200_000;
	for (let it = 0; it < maxIterations; it++) {
		if (it % 512 === 0 && cpuMs() > deadline) break;
		const temperature = hot * 0.005 ** ((it % cycle) / cycle);
		const before = s.value;
		const kind = random();
		let removed = -1;
		let added = -1;
		if (kind < 0.1 || !s.chosen.length) {
			added = Math.floor(random() * p.strips.length);
		} else {
			const k = Math.floor(random() * s.chosen.length);
			removed = s.removeAt(k);
			// Below 0.15 the strip is only removed.
			if (kind >= 0.15 && kind < 0.25) added = Math.floor(random() * p.strips.length);
			else if (kind >= 0.25) {
				const near = p.neighbours(removed);
				added = near[Math.floor(random() * near.length)] ?? -1;
			}
		}
		const possible = added < 0 || (s.chosen.length < MAX_STRIPS && s.fits(added));
		if (possible && added >= 0) s.add(added);
		const next = possible ? score(s) : Infinity;
		if (next - current > -temperature * Math.log(1 - random())) {
			if (possible && added >= 0) s.removeAt(s.chosen.length - 1);
			if (removed >= 0) s.add(removed);
			s.value = before;
		} else {
			current = next;
			if (current < best - EPS) {
				best = current;
				report(s);
			}
		}
	}
}

/** (e) J plus a charge on peak to peak, scaled so that weight 1 counts pv²/12 like a mean square. */
export const withPeak =
	(weight: number) =>
	(s: State): number => {
		let min = Infinity;
		let max = -Infinity;
		for (const v of s.residual) {
			if (v < min) min = v;
			if (v > max) max = v;
		}
		return s.value + (weight * s.residual.length * (max - min) ** 2) / 12;
	};

/**
 * (d) Non-negative convex relaxation (FISTA; the layer limit is left to the rounding), then
 * randomised rounding over its support followed by one-strip search.
 */
export function relaxAndRound(p: Problem, report: Report, deadline: number, seed = 1): void {
	const count = p.strips.length;
	const x = new Float64Array(count);
	const y = new Float64Array(count);
	const gradient = new Float64Array(count);
	const residual = p.target.slice();
	/** target + hP·A·v */
	const fill = (v: Float64Array) => {
		residual.set(p.target);
		for (let j = 0; j < count; j++) if (v[j] !== 0) p.addEffect(residual, j, v[j]);
	};
	// Largest eigenvalue of h²AᵀPA by power iteration gives the step size.
	let v = new Float64Array(count).fill(1 / Math.sqrt(count));
	let lipschitz = 1;
	for (let i = 0; i < 20; i++) {
		fill(v);
		for (let k = 0; k < residual.length; k++) residual[k] -= p.target[k];
		p.correlations(residual, gradient);
		let norm = 0;
		for (let j = 0; j < count; j++) norm += gradient[j] ** 2;
		norm = Math.sqrt(norm);
		lipschitz = 2 * p.h * norm;
		v = gradient.map((g) => g / norm);
	}
	let momentum = 1;
	const relaxDeadline = cpuMs() + (deadline - cpuMs()) / 2;
	for (let it = 0; it < 1500 && cpuMs() < relaxDeadline; it++) {
		fill(y);
		p.correlations(residual, gradient);
		const next = (1 + Math.sqrt(1 + 4 * momentum * momentum)) / 2;
		for (let j = 0; j < count; j++) {
			const value = Math.max(0, y[j] - (2 * p.h * gradient[j] + p.cost[j]) / lipschitz);
			y[j] = value + ((momentum - 1) / next) * (value - x[j]);
			x[j] = value;
		}
		momentum = next;
	}
	const support: number[] = [];
	for (let j = 0; j < count; j++) if (x[j] > 1e-4) support.push(j);
	if (!support.length) return;
	multiStart(
		p,
		report,
		deadline,
		seed,
		Infinity,
		support,
		support.map((j) => x[j])
	);
}
