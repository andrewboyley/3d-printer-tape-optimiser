/**
 * How much may a fit be believed? Compares ways of turning a measurement into a tape model on
 * simulated beds. `node docs/research/fit-limits.mjs [flatness|sequence] [noise]`, see fit-limits.md.
 */
import { fitTapeModel, type FitPrior, type FitRound } from '../../src/lib/domain/fit.ts';
import { dot, solveLinearSystem } from '../../src/lib/domain/linear-algebra.ts';
import { centroid } from '../../src/lib/domain/plane.ts';
import { planStrips, type PlanOptions } from '../../src/lib/domain/planner.ts';
import { latticeGrid } from '../../src/lib/domain/sampling.ts';
import { lineScanPoints } from './line-scan-points.ts';
import { DEFAULT_SETTINGS as S } from '../../src/lib/domain/settings.ts';
import { predictedRise, tapeResponse } from '../../src/lib/domain/tape-model.ts';
import { surfaceHeight } from '../../src/lib/domain/testing/synthetic-bed.ts';
import type { Point, Rect, TapeModel } from '../../src/lib/domain/types.ts';

const H = S.tapeHeight;
const L = S.bridgingLength;
const REGION = { x0: 3, x1: 232, y0: 3, y1: 232 };
const GRID = latticeGrid(REGION, 12, 12).points;
const u = (x: number) => (x - 117.5) / 117.5;
const gauss = (x: number, y: number, cx: number, cy: number, s: number) =>
	Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s));
const BEDS: ((x: number, y: number) => number)[] = [
	(x, y) => 0.1 * (u(x) ** 2 + u(y) ** 2),
	(x, y) => -0.1 * (u(x) ** 2 + u(y) ** 2),
	(x, y) => 0.1 * u(x) * u(y),
	(x, y) => -0.25 * gauss(x, y, 235, 235, 70),
	(x) => 0.2 * u(x) ** 2,
	(x, y) => -0.18 * gauss(x, y, 150, 90, 28),
	surfaceHeight,
	(x, y) => 0.04 * Math.sin(x / 45 + 1) * Math.cos(y / 55) + 0.025 * Math.sin((x + 2 * y) / 60)
];

/** Seeded uniform generator in [0, 1) (mulberry32). */
function rng(seed: number): () => number {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const normal = (random: () => number) =>
	Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

const options = (model: TapeModel): PlanOptions => ({
	...model,
	rollWidth: S.tapeWidth,
	bedWidth: S.bedWidth,
	bedDepth: S.bedDepth,
	maxLayers: S.maxLayers,
	freedom: 'offset',
	step: S.placementStep,
	maxStrips: 25,
	noise: S.probeNoise,
	tapeCost: S.tapeCost,
	pieceCost: S.pieceCost,
	allowHalfWidth: S.allowHalfWidth,
	region: REGION
});

const plans = BEDS.map(
	(bed) =>
		planStrips(
			GRID,
			GRID.map(([x, y]) => bed(x, y)),
			[],
			options({ height: H, bridgingLength: L })
		).strips
);

/** A way of turning one round into a model, given what was entered. */
type Method = (round: FitRound) => TapeModel | null;

const entered = { height: H, bridgingLength: L };
/** A noise given on the command line limits a run to it, to run two side by side. */
const NOISES = [0.003, 0.01].filter(
	(noise, _, all) =>
		process.argv.includes(`${noise}`) || !all.some((n) => process.argv.includes(`${n}`))
);
const within = (value: number, of: number, [low, high]: readonly number[]) =>
	value >= low * of && value <= high * of;

const limited =
	(
		heights: readonly number[],
		lengths: readonly number[],
		spreads?: { h: number; l: number }
	): Method =>
	(round) => {
		const prior: FitPrior | undefined = spreads && {
			...entered,
			heightSpread: spreads.h,
			lengthSpread: spreads.l
		};
		const model = fitTapeModel([round], undefined, prior)!;
		return within(model.height, H, heights) && within(model.bridgingLength, L, lengths)
			? model
			: null;
	};

/**
 * The h of a fit that may also bend the plane into a bowl: if the bed did that between the two
 * measurements, it differs from the plain fit's.
 */
function heightWithBowl({ points, rise, added }: FitRound): number {
	const [cx, cy] = centroid(points);
	let best = { error: Infinity, height: 0 };
	for (let length = 5; length <= 100; length += 2.5) {
		const columns = [
			points.map(([x, y]) => added.reduce((sum, s) => sum + tapeResponse(s, x, y, length), 0)),
			points.map(() => 1),
			points.map(([x]) => (x - cx) / 100),
			points.map(([, y]) => (y - cy) / 100),
			points.map(([x, y]) => ((x - cx) / 100) ** 2 + ((y - cy) / 100) ** 2)
		];
		const solution = solveLinearSystem(
			columns.map((a) => columns.map((b) => dot(a, b))),
			columns.map((a) => dot(a, rise))
		);
		const error = rise.reduce(
			(sum, z, i) => sum + (z - columns.reduce((t, c, j) => t + c[i] * solution[j], 0)) ** 2,
			0
		);
		if (error < best.error) best = { error, height: solution[0] };
	}
	return best.height;
}

const pull = limited([0.5, 1.6], [0.5, 2], { h: 0.25, l: 0.3 });
const bowlCheck =
	(tolerance: number): Method =>
	(round) => {
		const model = pull(round);
		const height = fitTapeModel([round])!.height;
		return model && Math.abs(heightWithBowl(round) - height) <= tolerance * H ? model : null;
	};

const METHODS: Record<string, Method> = {
	none: () => null,
	'old app': (round) => {
		const model = fitTapeModel([round])!;
		return model.height > 0.005 && model.height < 1 ? model : null;
	},
	'limits h 0.67-1.5': limited([0.67, 1.5], [0.5, 2]),
	'limits h 0.5-1.6': limited([0.5, 1.6], [0.5, 2]),
	'pull h .2': limited([0.5, 1.6], [0.5, 2], { h: 0.2, l: 0.3 }),
	'pull h .25 (chosen)': pull,
	'pull h .3': limited([0.5, 1.6], [0.5, 2], { h: 0.3, l: 0.3 }),
	'pull h .25, l .5': limited([0.5, 1.6], [0.33, 3], { h: 0.25, l: 0.5 }),
	'chosen + bowl 0.3': bowlCheck(0.3),
	'chosen + bowl 0.6': bowlCheck(0.6)
};

interface Scenario {
	name: string;
	/** True height and ℓ as multiples of the entered ones. */
	truths: [number, number][];
	/** Height change of the bed's corners against its middle between the two measurements. */
	warp?: number;
}

const corners = (d: number): [number, number][] =>
	[1 - d, 1 + d].flatMap((h) => [1 - d, 1 + d].map((l): [number, number] => [h, l]));

const SCENARIOS: Scenario[] = [
	{ name: 'guess right', truths: [[1, 1]] },
	{ name: 'off 20%', truths: corners(0.2) },
	{ name: 'off 50%', truths: corners(0.5) },
	{ name: 'tape 2x entered', truths: [[2, 1]] },
	{ name: 'tape 0.4x entered', truths: [[0.4, 1]] },
	{ name: 'bed +0.05', truths: corners(0.2), warp: 0.05 },
	{ name: 'bed -0.05', truths: corners(0.2), warp: -0.05 },
	{ name: 'bed +0.02', truths: corners(0.2), warp: 0.02 }
];

/** One before/after comparison as the app would get it. */
function simulate(
	kind: 'line' | 'four',
	bed: number,
	truth: TapeModel,
	noise: number,
	warp: number,
	random: () => number
) {
	const added: Rect[] =
		kind === 'line'
			? [plans[bed].reduce((a, b) => (area(a) >= area(b) ? a : b))]
			: plans[bed].slice(0, 4);
	const actual = added.map((s) => {
		const dx = 2.5 * normal(random);
		const dy = 2.5 * normal(random);
		return { x0: s.x0 + dx, x1: s.x1 + dx, y0: s.y0 + dy, y1: s.y1 + dy };
	});
	const points = kind === 'line' ? lineScanPoints(added[0], REGION) : GRID;
	const change = ([x, y]: Point) => (warp * (u(x) ** 2 + u(y) ** 2)) / 2;
	const rise = points.map(
		(p) => predictedRise(actual, p, truth) + change(p) + 0.01 + noise * Math.SQRT2 * normal(random)
	);
	return { round: { points, rise, added }, actual };
}

const area = (r: Rect) => (r.x1 - r.x0) * (r.y1 - r.y0);
const quantile = (values: number[], q: number) =>
	[...values].sort((a, b) => a - b)[Math.round(q * (values.length - 1))];
const percent = (v: number) => `${Math.round(100 * v)}`;

function errors() {
	for (const kind of ['line', 'four'] as const)
		for (const noise of NOISES) {
			console.log(
				`\n### ${kind === 'line' ? 'Line scan' : 'Mesh after four strips'}, noise ${noise}`
			);
			console.log('h error median/90th, ℓ error median/90th, % rejected');
			for (const scenario of SCENARIOS) {
				console.log(`-- ${scenario.name}`);
				for (const [name, method] of Object.entries(METHODS)) {
					const h: number[] = [];
					const l: number[] = [];
					let rejected = 0;
					const random = rng(1);
					for (let bed = 0; bed < BEDS.length; bed++)
						for (let trial = 0; trial < 48; trial++) {
							const [fh, fl] = scenario.truths[trial % scenario.truths.length];
							const truth = { height: H * fh, bridgingLength: L * fl };
							const { round } = simulate(kind, bed, truth, noise, scenario.warp ?? 0, random);
							const model = method(round);
							if (!model) rejected++;
							const used = model ?? entered;
							h.push(Math.abs(used.height / truth.height - 1));
							l.push(Math.abs(used.bridgingLength / truth.bridgingLength - 1));
						}
					console.log(
						`${name.padEnd(22)} h ${percent(quantile(h, 0.5))}/${percent(quantile(h, 0.9))}  ℓ ${percent(quantile(l, 0.5))}/${percent(quantile(l, 0.9))}  rej ${name === 'none' ? '-' : percent(rejected / h.length)}`
					);
				}
			}
		}
}

/** RMS of the true surface after the four strips and whatever the model then adds, on a 5 mm grid. */
function flatness() {
	const dense = latticeGrid(REGION, 47, 47).points;
	const rms = (heights: number[]) => {
		const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
		return Math.sqrt(heights.reduce((a, b) => a + (b - mean) ** 2, 0) / heights.length);
	};
	for (const noise of NOISES)
		for (const scenario of SCENARIOS.filter((s) => !s.name.startsWith('bed +0.02'))) {
			const results: Record<string, number[]> = {};
			const random = rng(2);
			for (let bed = 0; bed < BEDS.length; bed++)
				for (let trial = 0; trial < scenario.truths.length; trial++) {
					const [fh, fl] = scenario.truths[trial];
					const truth = { height: H * fh, bridgingLength: L * fl };
					const warp = scenario.warp ?? 0;
					const { round, actual } = simulate('four', bed, truth, noise, warp, random);
					const change = ([x, y]: Point) => (warp * (u(x) ** 2 + u(y) ** 2)) / 2;
					const now = (p: Point) => BEDS[bed](p[0], p[1]) + change(p);
					const heights = GRID.map(
						(p) => now(p) + predictedRise(actual, p, truth) + noise * normal(random)
					);
					for (const name of ['none', 'old app', 'limits h 0.5-1.6', 'pull h .25 (chosen)']) {
						const model = METHODS[name](round) ?? entered;
						const rest = planStrips(
							GRID,
							heights,
							round.added.map((s) => ({ ...s })),
							options(model)
						).strips;
						(results[name] ??= []).push(
							rms(dense.map((p) => now(p) + predictedRise([...actual, ...rest], p, truth)))
						);
					}
				}
			console.log(
				`noise ${noise}, ${scenario.name}: ` +
					Object.entries(results)
						.map(([name, v]) => `${name} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(4)}`)
						.join(' | ')
			);
		}
}

/**
 * One bad comparison (the bed changed by 0.05 mm) followed by good ones: is it better left out of
 * the pooled fit, or kept?
 */
function sequence() {
	const prior = { ...entered, heightSpread: 0.25, lengthSpread: 0.3 };
	const accept = (rounds: FitRound[]) => {
		const model = fitTapeModel(rounds, undefined, prior);
		return model && within(model.height, H, [0.5, 1.6]) && within(model.bridgingLength, L, [0.5, 2])
			? model
			: null;
	};
	for (const noise of NOISES)
		for (const warp of [0.05, -0.05]) {
			const errors: Record<string, number[]> = { none: [], 'all pooled': [], 'bad left out': [] };
			const random = rng(3);
			for (let bed = 0; bed < BEDS.length; bed++)
				for (let trial = 0; trial < 24; trial++) {
					const [fh, fl] = corners(0.2)[trial % 4];
					const truth = { height: H * fh, bridgingLength: L * fl };
					const rounds = [warp, 0, 0].map(
						(w) => simulate('four', bed, truth, noise, w, random).round
					);
					const judged = rounds.filter((round) => accept([round]));
					for (const [name, model] of Object.entries({
						none: null,
						'all pooled': accept(rounds),
						'bad left out': judged.length ? accept(judged) : null
					}))
						errors[name].push(Math.abs((model ?? entered).height / truth.height - 1));
				}
			console.log(
				`noise ${noise}, first round bed ${warp}: ` +
					Object.entries(errors)
						.map(
							([name, h]) => `${name} h ${percent(quantile(h, 0.5))}/${percent(quantile(h, 0.9))}`
						)
						.join(' | ')
			);
		}
}

if (process.argv.includes('flatness')) flatness();
else if (process.argv.includes('sequence')) sequence();
else errors();
