/** Test beds and the planner's optimisation problem in a form that is quick to evaluate. */
import { LayerCoverage } from '../../../src/lib/domain/layer-coverage.ts';
import { flatness, planeResidual } from '../../../src/lib/domain/plane.ts';
import type { PlanOptions } from '../../../src/lib/domain/planner.ts';
import { latticeGrid } from '../../../src/lib/domain/sampling.ts';
import { DEFAULT_SETTINGS as S } from '../../../src/lib/domain/settings.ts';
import { buildStripCandidates } from '../../../src/lib/domain/strip-candidates.ts';
import { decayRate, predictedRise, stepResponse } from '../../../src/lib/domain/tape-model.ts';
import { surfaceHeight } from '../../../src/lib/domain/testing/synthetic-bed.ts';
import type { Point, Rect, Strip } from '../../../src/lib/domain/types.ts';

export const REGION = { x0: 3, x1: 232, y0: 3, y1: 232 };
export const MAX_STRIPS = 25;

const gauss = (x: number, y: number, cx: number, cy: number, s: number) =>
	Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s));
const u = (x: number) => (x - 117.5) / 117.5;

/** Noise-free surfaces in mm on the default 235 mm bed. */
export const BEDS: Record<string, (x: number, y: number) => number> = {
	bowl: (x, y) => 0.1 * (u(x) ** 2 + u(y) ** 2),
	dome: (x, y) => -0.1 * (u(x) ** 2 + u(y) ** 2),
	saddle: (x, y) => 0.1 * u(x) * u(y),
	corner: (x, y) => -0.25 * gauss(x, y, 235, 235, 70),
	taco: (x) => 0.2 * u(x) ** 2,
	dip: (x, y) => -0.18 * gauss(x, y, 150, 90, 28),
	demo: (x, y) => surfaceHeight(x, y),
	warp: (x, y) =>
		0.04 * Math.sin(x / 45 + 1) * Math.cos(y / 55) + 0.025 * Math.sin((x + 2 * y) / 60)
};

/** Name of a benchmark case: bed, grid size and noise seed, e.g. `bowl-12-1`. */
export const CASES: string[] = [
	...Object.keys(BEDS).flatMap((bed) => [1, 2, 3].map((seed) => `${bed}-12-${seed}`)),
	...['bowl', 'corner', 'demo'].flatMap((bed) => [1, 2, 3].map((seed) => `${bed}-7-${seed}`)),
	...['dip', 'saddle'].flatMap((bed) => [1, 2, 3].map((seed) => `${bed}-5-${seed}`))
];

/** Seeded uniform generator in [0, 1) (mulberry32). */
export function rng(seed: number): () => number {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export const normal = (random: () => number): number =>
	Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

export const OPTIONS: PlanOptions = {
	height: S.tapeHeight,
	bridgingLength: S.bridgingLength,
	rollWidth: S.tapeWidth,
	bedWidth: S.bedWidth,
	bedDepth: S.bedDepth,
	maxLayers: S.maxLayers,
	freedom: 'offset',
	step: S.placementStep,
	maxStrips: MAX_STRIPS,
	noise: S.probeNoise,
	tapeCost: S.tapeCost,
	pieceCost: S.pieceCost,
	allowHalfWidth: S.allowHalfWidth,
	region: REGION
};

export function loadCase(name: string) {
	const [bed, size, seed] = name.split('-');
	const grid = latticeGrid(REGION, Number(size), Number(size));
	const random = rng(Number(seed) * 1000 + Object.keys(BEDS).indexOf(bed) * 37 + Number(size));
	const heights = grid.points.map(([x, y]) => BEDS[bed](x, y) + S.probeNoise * normal(random));
	return { name, bed, grid, heights };
}

export const area = (r: Rect) => (r.x1 - r.x0) * (r.y1 - r.y0);

/**
 * The problem: minimise |P(z + hAx)|² + Σ cost_j x_j, cost_j = price·area_j + Nσ² per strip,
 * with x_j non-negative integers, Σx ≤ 25 and at most 4 layers per cell. Only offset removal.
 * The response is separable on a lattice, so all correlations cost ~12× less than point by point.
 */
export class Problem {
	readonly strips: Required<Strip>[];
	readonly n: number;
	readonly columns: number;
	readonly rows: number;
	readonly h: number;
	readonly perStrip: number;
	readonly price: number;
	/** price·area + Nσ². */
	readonly cost: Float64Array;
	/** |P a_j|². */
	norm: Float64Array;
	readonly cells: number[][];
	readonly cellCount: number;
	readonly xs: Float64Array[] = [];
	readonly ys: Float64Array[] = [];
	readonly xi: Int32Array;
	readonly yi: Int32Array;
	/** P z. */
	target: Float64Array;
	/** Layers already on the bed. */
	readonly baseLayers: Int16Array;
	readonly points: readonly Point[];
	/** Candidates sharing an x segment and y segment neighbour, for shift and resize moves. */
	private readonly index = new Map<string, number>();

	constructor(
		grid: ReturnType<typeof loadCase>['grid'],
		heights: ArrayLike<number>,
		model = OPTIONS,
		existing: readonly Rect[] = [],
		keep: (s: Strip) => boolean = () => true
	) {
		this.points = grid.points;
		this.columns = grid.columns;
		this.rows = grid.rows;
		this.n = grid.points.length;
		this.target = center(Float64Array.from(heights));
		this.perStrip = this.n * model.noise ** 2;
		this.price = (model.tapeCost * this.perStrip) / (model.bedWidth * model.bedDepth);
		this.strips = buildStripCandidates(model).filter(keep);
		const count = this.strips.length;
		const coverage = new LayerCoverage(model.bedWidth, model.bedDepth, model.maxLayers);
		this.cellCount = Math.ceil(model.bedWidth / 10) * Math.ceil(model.bedDepth / 10);
		this.cells = this.strips.map((s) => coverage.cellsUnder(s));
		this.h = model.height;
		this.baseLayers = new Int16Array(this.cellCount);
		for (const s of existing) for (const c of coverage.cellsUnder(s)) this.baseLayers[c]++;
		const beta = decayRate(model.bridgingLength);
		const segment = (
			store: Float64Array[],
			keys: Map<string, number>,
			from: number,
			to: number,
			axis: 0 | 1
		) => {
			const key = `${from},${to}`;
			let id = keys.get(key);
			if (id === undefined) {
				const size = axis === 0 ? this.columns : this.rows;
				id = store.length;
				store.push(
					Float64Array.from({ length: size }, (_, i) => {
						const at = grid.points[axis === 0 ? i : i * this.columns][axis];
						return stepResponse(at - from, beta) - stepResponse(at - to, beta);
					})
				);
				keys.set(key, id);
			}
			return id;
		};
		const xKeys = new Map<string, number>();
		const yKeys = new Map<string, number>();
		this.xi = new Int32Array(count);
		this.yi = new Int32Array(count);
		this.cost = new Float64Array(count);
		this.norm = new Float64Array(count);
		const sum = (a: Float64Array) => a.reduce((t, v) => t + v, 0);
		const square = (a: Float64Array) => a.reduce((t, v) => t + v * v, 0);
		this.strips.forEach((s, j) => {
			this.xi[j] = segment(this.xs, xKeys, s.x0, s.x1, 0);
			this.yi[j] = segment(this.ys, yKeys, s.y0, s.y1, 1);
			const x = this.xs[this.xi[j]];
			const y = this.ys[this.yi[j]];
			this.cost[j] = this.price * area(s) + this.perStrip;
			this.norm[j] = square(x) * square(y) - (sum(x) * sum(y)) ** 2 / this.n;
			this.index.set(key(s), j);
		});
	}

	/** <residual, a_j> for every candidate (equals <residual, P a_j> for a centred residual). */
	correlations(residual: Float64Array, out: Float64Array): Float64Array {
		const { columns, rows } = this;
		const v = new Float64Array(this.ys.length * columns);
		for (let b = 0; b < this.ys.length; b++) {
			const y = this.ys[b];
			for (let row = 0; row < rows; row++)
				for (let c = 0; c < columns; c++)
					v[b * columns + c] += y[row] * residual[row * columns + c];
		}
		for (let j = 0; j < out.length; j++) {
			const x = this.xs[this.xi[j]];
			const base = this.yi[j] * columns;
			let total = 0;
			for (let c = 0; c < columns; c++) total += x[c] * v[base + c];
			out[j] = total;
		}
		return out;
	}

	correlation(residual: Float64Array, j: number): number {
		const x = this.xs[this.xi[j]];
		const y = this.ys[this.yi[j]];
		let total = 0;
		for (let row = 0; row < this.rows; row++) {
			let inner = 0;
			const base = row * this.columns;
			for (let c = 0; c < this.columns; c++) inner += x[c] * residual[base + c];
			total += y[row] * inner;
		}
		return total;
	}

	/** r += sign·h·P a_j */
	addEffect(residual: Float64Array, j: number, sign: number): void {
		const x = this.xs[this.xi[j]];
		const y = this.ys[this.yi[j]];
		let mean = 0;
		for (let row = 0; row < this.rows; row++)
			for (let c = 0; c < this.columns; c++) mean += x[c] * y[row];
		mean /= this.n;
		const scale = sign * this.h;
		for (let row = 0; row < this.rows; row++)
			for (let c = 0; c < this.columns; c++)
				residual[row * this.columns + c] += scale * (x[c] * y[row] - mean);
	}

	/** The candidate with the given rectangle, if any. */
	find(s: Rect & { stripWidth?: number }): number | undefined {
		return this.index.get(key(s));
	}

	/** Candidates one or two steps away: shifted, lengthened, shortened. */
	neighbours(j: number): number[] {
		const s = this.strips[j];
		const found: number[] = [];
		for (const d of [-20, -10, 10, 20])
			for (const [a, b, c, e] of [
				[d, d, 0, 0],
				[0, 0, d, d],
				[d, 0, 0, 0],
				[0, d, 0, 0],
				[0, 0, d, 0],
				[0, 0, 0, d]
			]) {
				const id = this.index.get(
					key({
						x0: s.x0 + a,
						x1: s.x1 + b,
						y0: s.y0 + c,
						y1: s.y1 + e,
						stripWidth: s.stripWidth
					})
				);
				if (id !== undefined) found.push(id);
			}
		return found;
	}
}

const key = (s: Rect & { stripWidth?: number }) =>
	`${s.x0},${s.x1},${s.y0},${s.y1},${s.stripWidth}`;

export function center(values: Float64Array): Float64Array {
	let mean = 0;
	for (const v of values) mean += v;
	mean /= values.length;
	return values.map((v) => v - mean);
}

/** Figures of a plan, recomputed from the app's own model code, not from the search's running state. */
export function evaluate(problem: Problem, heights: ArrayLike<number>, strips: readonly Rect[]) {
	const model = { height: problem.h, bridgingLength: OPTIONS.bridgingLength };
	const residual = planeResidual(
		problem.points,
		problem.points.map((p, i) => heights[i] + predictedRise(strips, p, model)),
		'offset'
	);
	const sse = residual.reduce((t, v) => t + v * v, 0);
	const tapeArea = strips.reduce((t, s) => t + area(s), 0);
	const { rms, pv } = flatness(residual);
	const metres = strips.reduce((t, s) => t + Math.max(s.x1 - s.x0, s.y1 - s.y0), 0) / 1000;
	const j0 = sse + problem.price * tapeArea;
	const coverage = new LayerCoverage(OPTIONS.bedWidth, OPTIONS.bedDepth, OPTIONS.maxLayers);
	let feasible = strips.length <= MAX_STRIPS;
	for (const s of strips) {
		const cells = coverage.cellsUnder(s);
		if (!coverage.hasRoomFor(cells)) feasible = false;
		coverage.add(cells);
		if (s.x0 < 0 || s.y0 < 0 || s.x1 > OPTIONS.bedWidth + 1e-9 || s.y1 > OPTIONS.bedDepth + 1e-9)
			feasible = false;
	}
	return {
		J: j0 + problem.perStrip * strips.length,
		J0: j0,
		rms,
		pv,
		n: strips.length,
		metres,
		feasible
	};
}

/** Expected squared error over several tape models: the scenarios' residuals stacked. */
export class RobustProblem extends Problem {
	private readonly parts: Problem[];
	private readonly gain: number[];

	constructor(
		grid: ReturnType<typeof loadCase>['grid'],
		heights: ArrayLike<number>,
		scale: readonly number[] = [0.7, 1, 1.3]
	) {
		super(grid, heights);
		this.parts = [];
		this.gain = [];
		const share = 1 / scale.length;
		for (const h of scale)
			for (const l of scale) {
				const model = { ...OPTIONS, bridgingLength: OPTIONS.bridgingLength * l };
				this.parts.push(new Problem(grid, heights, model));
				this.gain.push(h * share);
			}
		const m = this.parts.length;
		const n = this.n;
		const target = new Float64Array(m * n);
		for (let s = 0; s < m; s++)
			target.set(
				this.target.map((v) => v / Math.sqrt(m)),
				s * n
			);
		this.target = target;
		this.norm = this.norm.map((_, j) =>
			this.parts.reduce((t, part, s) => {
				const g = scale[Math.floor(s / scale.length)];
				return t + (g * g * part.norm[j]) / m;
			}, 0)
		);
	}

	correlation(residual: Float64Array, j: number): number {
		return this.parts.reduce(
			(t, part, s) =>
				t + this.gain[s] * part.correlation(residual.subarray(s * this.n, (s + 1) * this.n), j),
			0
		);
	}

	correlations(residual: Float64Array, out: Float64Array): Float64Array {
		out.fill(0);
		const one = new Float64Array(out.length);
		this.parts.forEach((part, s) => {
			part.correlations(residual.subarray(s * this.n, (s + 1) * this.n), one);
			for (let j = 0; j < out.length; j++) out[j] += this.gain[s] * one[j];
		});
		return out;
	}

	addEffect(residual: Float64Array, j: number, sign: number): void {
		this.parts.forEach((part, s) =>
			part.addEffect(residual.subarray(s * this.n, (s + 1) * this.n), j, sign * this.gain[s])
		);
	}
}

/** CPU time of this process in ms: budgets measured this way hardly depend on what else is running. */
export const cpuMs = (): number => {
	const { user, system } = process.cpuUsage();
	return (user + system) / 1000;
};
