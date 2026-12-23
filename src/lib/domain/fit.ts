/**
 * @module Closed-loop calibration: from the rise measured after sticking tape, fit the effective
 * height h and the bridging length ℓ, with a separate plane per round for homing and bed movement.
 */
import { solveLinearSystem } from './linear-algebra.ts';
import { centroid, TILT_UNIT } from './plane.ts';
import { tapeResponse } from './tape-model.ts';
import type { Point, Rect, TapeModel } from './types.ts';

/** One before/after comparison. */
export interface FitRound {
	points: readonly Point[];
	/** Measured height change at each point. */
	rise: readonly number[];
	/** Strips that were added between the two measurements. */
	added: readonly Rect[];
}

/** A tape model derived from measurements. */
export interface FittedModel extends TapeModel {
	/** RMS of what the model does not explain. */
	rms: number;
	sampleCount: number;
}

/** Range of bridging lengths searched. */
export interface BridgingSearch {
	min: number;
	max: number;
	step: number;
}

/**
 * What the fit is pulled towards. The less the measurements can tell, the more this decides.
 */
export interface FitPrior extends TapeModel {
	/** How far off the height may well be, as a fraction of it. */
	heightSpread: number;
	/** How far off ℓ may well be, as a natural logarithm of the ratio. */
	lengthSpread: number;
}

const DEFAULT_SEARCH: BridgingSearch = { min: 5, max: 100, step: 2.5 };
const PLANE_TERMS = 3;
const RIDGE = 1e-9;

/**
 * For every ℓ on a grid, least squares gives h and the per-round planes; the best ℓ is kept.
 *
 * @param rounds - All before/after comparisons, pooled.
 * @param search - Bridging lengths to try.
 * @returns The best model, or `null` without any round.
 */
export function fitTapeModel(
	rounds: readonly FitRound[],
	search: BridgingSearch = DEFAULT_SEARCH,
	prior?: FitPrior
): FittedModel | null {
	if (!rounds.length) return null;
	// The noise of the measurements, as the unrestricted fit sees it: none leaves the prior no say.
	const noise = prior ? fitTapeModel(rounds, search)!.rms : 0;
	let best: (TapeModel & { error: number; score: number; samples: number }) | null = null;
	for (let length = search.min; length <= search.max + 1e-9; length += search.step) {
		const rows = designRows(rounds, length);
		const pull = prior ? [heightPull(rows, prior, noise)] : [];
		const solution = leastSquares([...rows, ...pull]);
		const squares = (some: readonly Row[]) =>
			some.reduce((sum, { coefficients, target }) => {
				const predicted = coefficients.reduce((total, x, j) => total + x * solution[j], 0);
				return sum + (target - predicted) ** 2;
			}, 0);
		const error = squares(rows);
		const score = prior
			? error +
				squares(pull) +
				(noise * (Math.log(length / prior.bridgingLength) / prior.lengthSpread)) ** 2
			: error;
		if (!best || score < best.score)
			best = {
				bridgingLength: length,
				height: solution[0],
				error,
				score,
				samples: rows.length
			};
	}
	if (!best) return null;
	return {
		height: best.height,
		bridgingLength: best.bridgingLength,
		rms: Math.sqrt(best.error / best.samples),
		sampleCount: best.samples
	};
}

/** The prior on h as one more equation, weighted like a measurement with the same noise. */
function heightPull(rows: readonly Row[], prior: FitPrior, noise: number): Row {
	const coefficients = new Array<number>(rows[0]?.coefficients.length ?? 1).fill(0);
	coefficients[0] = noise / (prior.heightSpread * prior.height);
	return { coefficients, target: noise / prior.heightSpread };
}

interface Row {
	coefficients: number[];
	target: number;
}

/** Unknowns: the shared height, then offset and two tilts for each round. */
function designRows(rounds: readonly FitRound[], bridgingLength: number): Row[] {
	const unknowns = 1 + PLANE_TERMS * rounds.length;
	return rounds.flatMap((round, k) => {
		const [meanX, meanY] = centroid(round.points);
		return round.points.map(([x, y], i) => {
			const coefficients = new Array<number>(unknowns).fill(0);
			coefficients[0] = round.added.reduce(
				(sum, strip) => sum + tapeResponse(strip, x, y, bridgingLength),
				0
			);
			const first = 1 + PLANE_TERMS * k;
			coefficients[first] = 1;
			coefficients[first + 1] = (x - meanX) / TILT_UNIT;
			coefficients[first + 2] = (y - meanY) / TILT_UNIT;
			return { coefficients, target: round.rise[i] };
		});
	});
}

function leastSquares(rows: readonly Row[]): number[] {
	const size = rows[0]?.coefficients.length ?? 0;
	const normal = Array.from({ length: size }, () => new Array<number>(size).fill(0));
	const target = new Array<number>(size).fill(0);
	for (const row of rows) {
		for (let a = 0; a < size; a++) {
			if (!row.coefficients[a]) continue;
			target[a] += row.coefficients[a] * row.target;
			for (let b = 0; b < size; b++) normal[a][b] += row.coefficients[a] * row.coefficients[b];
		}
	}
	for (let j = 0; j < size; j++) normal[j][j] += RIDGE;
	return solveLinearSystem(normal, target);
}
