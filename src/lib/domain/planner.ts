/**
 * @module Chooses which strips to add: greedy matching pursuit over every buildable strip, followed by
 * swap refinement, minimising the sum of squares of the non-flat part of the surface plus a price for
 * the tape used and, if asked for, one for each piece to cut and stick.
 */
import { LayerCoverage } from './layer-coverage.ts';
import { dot } from './linear-algebra.ts';
import {
	flatness,
	planeBasis,
	removeComponents,
	type Flatness,
	type PlaneFreedom
} from './plane.ts';
import { buildStripCandidates } from './strip-candidates.ts';
import { decayRate, stepResponse, tapeResponse } from './tape-model.ts';
import type { Point, Rect, Strip, TapeModel } from './types.ts';

/** Everything the planner needs to know besides the measurement. */
export interface PlanOptions extends TapeModel {
	rollWidth: number;
	bedWidth: number;
	bedDepth: number;
	maxLayers: number;
	freedom: PlaneFreedom;
	/** Length and position increment of the strips. */
	step: number;
	maxStrips: number;
	/** Probe noise in mm: smaller average improvements are not worth a strip. */
	noise: number;
	/**
	 * Extra improvement a strip has to bring for its tape, in units of the noise threshold per bed area
	 * covered. 0 ignores how much tape is used.
	 */
	tapeCost: number;
	/** Extra improvement every piece has to bring, in units of the noise threshold. 0 for none. */
	pieceCost: number;
	allowHalfWidth: boolean;
	region: Rect;
}

/** Outcome of {@link planStrips}. */
export interface Plan {
	/** New strips, largest first (the order to stick them in). */
	strips: Required<Strip>[];
	before: Flatness;
	after: Flatness;
	/** Predicted non-flat part at each point once the strips are placed. */
	residual: Float64Array;
	candidateCount: number;
}

const MAX_SWAP_PASSES = 3;
const IMPROVEMENT_TOLERANCE = 1e-12;

interface Candidate {
	strip: Required<Strip>;
	cells: number[];
}

interface Chosen {
	candidate: Candidate;
	/** Unit-height response with the allowed plane removed. */
	effect: Float64Array;
}

interface Scored {
	candidate: Candidate;
	/** Change of the sum of squares plus the price of the tape and piece if added; negative is better. */
	change: number;
}

/**
 * @param points - Measured positions in bed mm.
 * @param heights - Height at each point, including the effect of tape not yet measured.
 * @param existing - Strips already on the bed, counted against the layer limit.
 * @param options - Tape model, bed and search limits.
 * @returns The strips to add and the predicted flatness.
 */
export function planStrips(
	points: readonly Point[],
	heights: ArrayLike<number>,
	existing: readonly Rect[],
	options: PlanOptions
): Plan {
	const search = new StripSearch(points, heights, existing, options);
	const before = flatness(search.residual);
	search.addGreedily();
	search.refineBySwapping();
	const strips = search.chosen.map(({ candidate }) => ({ ...candidate.strip }));
	strips.sort((a, b) => area(b) - area(a));
	return {
		strips,
		before,
		after: flatness(search.residual),
		residual: search.residual,
		candidateCount: search.candidateCount
	};
}

const area = (rect: Rect): number => (rect.x1 - rect.x0) * (rect.y1 - rect.y0);

/** Mutable state of one planning run. */
class StripSearch {
	readonly chosen: Chosen[] = [];
	readonly residual: Float64Array;
	private readonly basis: Float64Array[];
	private readonly coverage: LayerCoverage;
	private readonly candidates: Candidate[];
	private readonly edgeCaches = [new Map<number, Float64Array>(), new Map<number, Float64Array>()];
	private readonly response: Float64Array;
	private readonly worthwhile: number;
	/** Sum of squares that one mm² of tape has to earn. */
	private readonly price: number;
	/** Sum of squares that one piece has to earn. */
	private readonly piecePrice: number;

	constructor(
		private readonly points: readonly Point[],
		heights: ArrayLike<number>,
		existing: readonly Rect[],
		private readonly options: PlanOptions
	) {
		this.basis = planeBasis(points, options.freedom);
		this.residual = removeComponents(this.basis, heights);
		this.response = new Float64Array(points.length);
		this.worthwhile = points.length * options.noise * options.noise;
		this.price = (options.tapeCost * this.worthwhile) / (options.bedWidth * options.bedDepth);
		this.piecePrice = options.pieceCost * this.worthwhile;
		this.coverage = new LayerCoverage(options.bedWidth, options.bedDepth, options.maxLayers);
		for (const strip of existing) this.coverage.add(this.coverage.cellsUnder(strip));
		this.candidates = buildStripCandidates(options).map((strip) => ({
			strip,
			cells: this.coverage.cellsUnder(strip)
		}));
	}

	get candidateCount(): number {
		return this.candidates.length;
	}

	/** Greedy matching pursuit until nothing is worth adding. Returns whether anything was added. */
	addGreedily(): boolean {
		let added = false;
		while (this.chosen.length < this.options.maxStrips) {
			const best = this.best(this.worthwhile);
			if (!best) break;
			this.chosen.push(this.apply(best.candidate));
			added = true;
		}
		return added;
	}

	/** Removes each strip in turn and re-adds the best candidate, or none, while that helps. */
	refineBySwapping(): void {
		for (let pass = 0; pass < MAX_SWAP_PASSES; pass++) {
			let improved = false;
			for (let k = 0; k < this.chosen.length; k++) {
				const sizeBefore = this.chosen.length;
				if (this.swap(k)) improved = true;
				if (this.chosen.length < sizeBefore) k--;
			}
			if (this.addGreedily()) improved = true;
			if (!improved) break;
		}
	}

	private swap(index: number): boolean {
		const current = this.chosen[index];
		const errorWithCurrent =
			dot(this.residual, this.residual) +
			this.price * area(current.candidate.strip) +
			this.piecePrice;
		this.withdraw(current);
		const errorWithout = dot(this.residual, this.residual);
		const best = this.best(-Infinity);
		const errorWithBest = best ? errorWithout + best.change : Infinity;
		if (Math.min(errorWithout, errorWithBest) >= errorWithCurrent - IMPROVEMENT_TOLERANCE) {
			this.coverage.add(current.candidate.cells);
			this.addToResidual(current.effect, 1);
			return false;
		}
		if (best && errorWithBest < errorWithout) this.chosen[index] = this.apply(best.candidate);
		else this.chosen.splice(index, 1);
		return true;
	}

	private apply(candidate: Candidate): Chosen {
		const effect = removeComponents(
			this.basis,
			this.points.map(([x, y]) => tapeResponse(candidate.strip, x, y, this.options.bridgingLength))
		);
		this.addToResidual(effect, 1);
		this.coverage.add(candidate.cells);
		return { candidate, effect };
	}

	private withdraw({ candidate, effect }: Chosen): void {
		this.addToResidual(effect, -1);
		this.coverage.remove(candidate.cells);
	}

	private addToResidual(effect: Float64Array, sign: 1 | -1): void {
		for (let i = 0; i < this.residual.length; i++)
			this.residual[i] += sign * this.options.height * effect[i];
	}

	/** Best candidate that lowers the sum of squares by more than `minimumGain`: 2h<e,Pr> + h²|Pr|². */
	private best(minimumGain: number): Scored | null {
		const { height } = this.options;
		const { residual, response } = this;
		let best: Candidate | null = null;
		let bestChange = -minimumGain;
		for (const candidate of this.candidates) {
			const { x0, x1, y0, y1 } = candidate.strip;
			const left = this.edgeResponse(x0, 0);
			const right = this.edgeResponse(x1, 0);
			const front = this.edgeResponse(y0, 1);
			const back = this.edgeResponse(y1, 1);
			let correlation = 0;
			for (let i = 0; i < residual.length; i++) {
				response[i] = (left[i] - right[i]) * (front[i] - back[i]);
				correlation += residual[i] * response[i];
			}
			if (correlation >= 0) continue;
			let norm = dot(response, response);
			for (const vector of this.basis) {
				const along = dot(vector, response);
				norm -= along * along;
			}
			const change =
				2 * height * correlation +
				height * height * norm +
				this.price * area(candidate.strip) +
				this.piecePrice;
			if (change < bestChange && this.coverage.hasRoomFor(candidate.cells)) {
				bestChange = change;
				best = candidate;
			}
		}
		return best ? { candidate: best, change: bestChange } : null;
	}

	/** Step response of one strip edge at every point, cached because many candidates share edges. */
	private edgeResponse(edge: number, axis: 0 | 1): Float64Array {
		const cache = this.edgeCaches[axis];
		const key = Math.round(edge * 100);
		let values = cache.get(key);
		if (!values) {
			const beta = decayRate(this.options.bridgingLength);
			values = Float64Array.from(this.points, (point) => stepResponse(point[axis] - edge, beta));
			cache.set(key, values);
		}
		return values;
	}
}
