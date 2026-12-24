/**
 * @module Scores every candidate strip quickly. A strip's response is a function of x times one of y,
 * and a measurement is a grid of a few x and y values, so sums over the points split into one pass per
 * front-to-back extent and a short sum per candidate, instead of every point for every candidate.
 */
import { decayRate, stepResponse } from './tape-model.ts';
import type { Point, Rect } from './types.ts';

/** The distinct extents of the strips along one axis, and the response of each at every grid line. */
interface Axis {
	/** Grid line of each point. */
	line: number[];
	lines: number;
	/** Extent of each strip. */
	of: Int32Array;
	/** `lines` responses per extent. */
	responses: Float64Array;
}

function axisOf(
	points: readonly Point[],
	rects: readonly Rect[],
	axis: 0 | 1,
	bridgingLength: number
): Axis {
	const [from, to] = axis === 0 ? (['x0', 'x1'] as const) : (['y0', 'y1'] as const);
	const at = [...new Set(points.map((point) => point[axis]))];
	const lineOf = new Map(at.map((value, i) => [value, i]));
	const extents = new Map<string, number>();
	const values: number[] = [];
	const beta = decayRate(bridgingLength);
	const of = Int32Array.from(rects, (rect) => {
		const key = `${rect[from]},${rect[to]}`;
		let extent = extents.get(key);
		if (extent === undefined) {
			extent = extents.size;
			extents.set(key, extent);
			for (const v of at)
				values.push(stepResponse(v - rect[from], beta) - stepResponse(v - rect[to], beta));
		}
		return extent;
	});
	return {
		line: points.map((point) => lineOf.get(point[axis])!),
		lines: at.length,
		of,
		responses: Float64Array.from(values)
	};
}

/** For one set of points and strips: each strip's |Pr|², and on demand its <e, r>. */
export class ScoreTable {
	/** |Pr|² of each strip's unit response r, P removing the basis. */
	readonly norms: Float64Array;
	private readonly x: Axis;
	private readonly y: Axis;
	private readonly correlations: Float64Array;

	constructor(
		points: readonly Point[],
		rects: readonly Rect[],
		basis: readonly Float64Array[],
		bridgingLength: number
	) {
		this.x = axisOf(points, rects, 0, bridgingLength);
		this.y = axisOf(points, rects, 1, bridgingLength);
		this.correlations = new Float64Array(rects.length);
		const square = (axis: Axis): Axis => ({ ...axis, responses: axis.responses.map((v) => v * v) });
		const ones = new Float64Array(points.length).fill(1);
		this.norms = this.sums(
			ones,
			square(this.x),
			square(this.y),
			new Float64Array(rects.length)
		).slice();
		const along = new Float64Array(rects.length);
		for (const vector of basis) {
			this.sums(vector, this.x, this.y, along);
			for (let j = 0; j < along.length; j++) this.norms[j] -= along[j] * along[j];
		}
	}

	/** @returns <values, r> for every strip; overwritten by the next call. */
	correlate(values: ArrayLike<number>): Float64Array {
		return this.sums(values, this.x, this.y, this.correlations);
	}

	/** Σ values_i · X(x_i) · Y(y_i) for every strip. */
	private sums(values: ArrayLike<number>, x: Axis, y: Axis, out: Float64Array): Float64Array {
		const columns = x.lines;
		const grid = new Float64Array(columns * y.lines);
		for (let i = 0; i < values.length; i++) grid[y.line[i] * columns + x.line[i]] += values[i];
		const extents = y.responses.length / y.lines;
		const folded = new Float64Array(extents * columns);
		for (let extent = 0; extent < extents; extent++)
			for (let row = 0; row < y.lines; row++) {
				const weight = y.responses[extent * y.lines + row];
				for (let c = 0; c < columns; c++)
					folded[extent * columns + c] += weight * grid[row * columns + c];
			}
		for (let j = 0; j < out.length; j++) {
			const from = x.of[j] * columns;
			const base = y.of[j] * columns;
			let total = 0;
			for (let c = 0; c < columns; c++) total += x.responses[from + c] * folded[base + c];
			out[j] = total;
		}
		return out;
	}
}
