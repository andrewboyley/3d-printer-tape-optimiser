/**
 * Tape where the bed was never measured: see unmeasured-area.md.
 * `node docs/research/unmeasured-area.mjs user|holdout|same`
 * `node docs/research/unmeasured-area.mjs sim <shard> <shards> <out.jsonl>`
 * `node docs/research/unmeasured-area.mjs report <out.jsonl>...`
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { fitPlane, flatness, planeResidual } from '../../src/lib/domain/plane.ts';
import { planStrips, type PlanOptions } from '../../src/lib/domain/planner.ts';
import { latticeGrid, type Grid } from '../../src/lib/domain/sampling.ts';
import { predictedRise } from '../../src/lib/domain/tape-model.ts';
import type { Point, Rect, Strip, TapeModel } from '../../src/lib/domain/types.ts';
import { BEDS, CASES, loadCase, normal, OPTIONS, REGION, rng } from './optimiser/problem.ts';

type Piece = Required<Strip>;
interface Rule {
	keep?: (s: Piece) => boolean;
	priced?: (s: Piece) => number;
}
const hooks = globalThis as { rule?: Rule };

const area = (r: Rect) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
const clip = <T extends Rect>(s: T, r: Rect): T => ({
	...s,
	x0: Math.max(s.x0, r.x0),
	x1: Math.min(s.x1, r.x1),
	y0: Math.max(s.y0, r.y0),
	y1: Math.min(s.y1, r.y1)
});
/** Share of a piece that lies over the measured area. */
const share = (s: Rect, r: Rect) => area(clip(s, r)) / area(s);
/** How far a piece reaches past the measured area. */
const past = (s: Rect, r: Rect) => Math.max(r.x0 - s.x0, s.x1 - r.x1, r.y0 - s.y0, s.y1 - r.y1, 0);

const atMost = (mm: number) => (region: Rect) => ({ keep: (s: Piece) => past(s, region) <= mm });
const mostly = (min: number) => (region: Rect) => ({
	keep: (s: Piece) => share(s, region) >= min
});
const dearer = (factor: number) => (region: Rect) => ({
	priced: (s: Piece) => area(s) + factor * (area(s) - area(clip(s, region)))
});

/** Candidate filters and prices; `region` is the measured area. */
const RULES: Record<string, (region: Rect) => Rule> = {
	today: () => ({}),
	'past 0': atMost(0),
	'past 10': atMost(10),
	'past 20': atMost(20),
	'past 30': atMost(30),
	'share 50%': mostly(0.5),
	'share 75%': mostly(0.75),
	'price x3': dearer(3),
	'price x10': dearer(10)
};

interface Surface {
	points: Point[];
	heights: number[];
}

/** Gaps wider than this get made-up points. */
const GAP = 10;
const EDGE = 3;

/**
 * The measured grid continued to 3 mm from the bed's edges, keeping the slope of the last two lines
 * (`gain` 1) or their last height (`gain` 0).
 */
function extend(
	grid: Grid,
	heights: readonly number[],
	options: PlanOptions,
	gain: number
): Surface {
	const axis = (n: number, from: number, to: number, size: number) => {
		const at = Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));
		const step = (to - from) / (n - 1);
		for (const [edge, sign] of [
			[EDGE, -1],
			[size - EDGE, 1]
		]) {
			const end = sign < 0 ? from : to;
			const gap = (edge - end) * sign;
			if (gap <= GAP) continue;
			const extra = Math.ceil(gap / step);
			for (let k = 1; k <= extra; k++) at.push(end + (sign * gap * k) / extra);
		}
		return at.sort((a, b) => a - b);
	};
	const { columns, rows, x0, x1, y0, y1 } = grid;
	const xs = axis(columns, x0, x1, options.bedWidth);
	const ys = axis(rows, y0, y1, options.bedDepth);
	// Nothing to add: keep the very same points, so that the plan is today's.
	if (xs.length === columns && ys.length === rows)
		return { points: grid.points, heights: [...heights] };
	/** Value along one line of the grid, continued past its ends. */
	const line = (value: (i: number) => number, n: number, from: number, to: number, v: number) => {
		const t = ((v - from) / (to - from)) * (n - 1);
		if (t < 0) return value(0) + gain * t * (value(1) - value(0));
		if (t > n - 1) return value(n - 1) + gain * (t - n + 1) * (value(n - 1) - value(n - 2));
		const i = Math.min(Math.floor(t), n - 2);
		return value(i) + (t - i) * (value(i + 1) - value(i));
	};
	const points: Point[] = [];
	const out: number[] = [];
	for (const y of ys)
		for (const x of xs) {
			points.push([x, y]);
			out.push(
				line((row) => line((c) => heights[row * columns + c], columns, x0, x1, x), rows, y0, y1, y)
			);
		}
	return { points, heights: out };
}

/** Rules that plan on a continued bed instead of filtering strips. */
const CONTINUED: Record<string, number> = { 'slope on': 1, 'held flat': 0 };
const NAMES = [...Object.keys(RULES), ...Object.keys(CONTINUED)];

function plan(name: string, grid: Grid, heights: number[], options: PlanOptions) {
	const surface =
		name in CONTINUED
			? extend(grid, heights, options, CONTINUED[name])
			: { points: grid.points, heights };
	hooks.rule = RULES[name]?.(grid);
	const start = process.cpuUsage();
	const { strips } = planStrips(surface.points, surface.heights, [], { ...options, region: grid });
	const { user, system } = process.cpuUsage(start);
	hooks.rule = undefined;
	return { strips, seconds: (user + system) / 1e6 };
}

// --- judging ---------------------------------------------------------------

function dense(width: number, depth: number): Point[] {
	const points: Point[] = [];
	for (let y = 0; y <= depth; y += 5) for (let x = 0; x <= width; x += 5) points.push([x, y]);
	return points;
}

const inside = ([x, y]: Point, r: Rect) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
const rms = (v: number[]) => Math.sqrt(v.reduce((t, x) => t + x * x, 0) / v.length);

/**
 * The true bed with its tape, less the plane that screws and homing would take from the measured
 * area: RMS inside it, outside it and over all, and peak to valley over all and outside.
 */
function judge(
	truth: (x: number, y: number) => number,
	strips: readonly Rect[],
	model: TapeModel,
	points: Point[],
	region: Rect
) {
	const z = points.map((p) => truth(p[0], p[1]) + predictedRise(strips, p, model));
	const within = points.map((p) => inside(p, region));
	const plane = fitPlane(
		points.filter((_, i) => within[i]),
		z.filter((_, i) => within[i])
	);
	const r = z.map((v, i) => v - plane(...points[i]));
	const out = r.filter((_, i) => !within[i]);
	return {
		in: rms(r.filter((_, i) => within[i])),
		out: out.length ? rms(out) : 0,
		all: rms(r),
		pv: flatness(r).pv,
		pvOut: out.length ? flatness(out).pv : 0
	};
}

const OFF: [number, number][] = [
	[0.7, 0.7],
	[0.7, 1.3],
	[1.3, 0.7],
	[1.3, 1.3]
];

function judgeBoth(
	truth: (x: number, y: number) => number,
	strips: readonly Rect[],
	points: Point[],
	region: Rect,
	options: PlanOptions
) {
	const exact = judge(truth, strips, options, points, region);
	const off = OFF.map(([h, l]) =>
		judge(
			truth,
			strips,
			{ height: options.height * h, bridgingLength: options.bridgingLength * l },
			points,
			region
		)
	);
	const mean = (k: keyof typeof exact) => off.reduce((t, q) => t + q[k], 0) / off.length;
	return { ...exact, offAll: mean('all'), offOut: mean('out'), offIn: mean('in') };
}

/** How the tape lies relative to the measured area. Metres are of full-width tape. */
function tape(strips: readonly Piece[], region: Rect, rollWidth: number) {
	const metres = (mm2: number) => mm2 / rollWidth / 1000;
	const out = (list: readonly Piece[]) =>
		list.reduce((t, s) => t + area(s) - area(clip(s, region)), 0);
	const over = strips.filter((s) => past(s, region) > 0);
	const mostlyOut = over.filter((s) => share(s, region) < 0.5);
	return {
		pieces: strips.length,
		metres: metres(strips.reduce((t, s) => t + area(s), 0)),
		outside: metres(out(strips)),
		over: over.length,
		mostlyOut: mostlyOut.length,
		mostlyOutMetres: metres(out(mostlyOut))
	};
}

/** Bilinear height anywhere on a surface made by {@link extend}. */
function reader({ points, heights }: Surface): (x: number, y: number) => number {
	const xs = [...new Set(points.map((p) => p[0]))];
	const ys = [...new Set(points.map((p) => p[1]))];
	const cell = (list: number[], v: number): [number, number] => {
		let i = 0;
		while (i < list.length - 2 && v >= list[i + 1]) i++;
		return [i, (v - list[i]) / (list[i + 1] - list[i])];
	};
	return (x, y) => {
		const [c, u] = cell(xs, x);
		const [r, w] = cell(ys, y);
		const h = (a: number, b: number) => heights[b * xs.length + a];
		return (
			(h(c, r) * (1 - u) + h(c + 1, r) * u) * (1 - w) +
			(h(c, r + 1) * (1 - u) + h(c + 1, r + 1) * u) * w
		);
	};
}

// --- the user's bed ----------------------------------------------------------

const MESH = [
	[0.035, 0.022, 0.015, 0.065, 0.208, 0.37, 0.452],
	[0.162, 0.112, 0.08, 0.072, 0.141, 0.233, 0.279],
	[0.095, 0.052, 0.025, 0.012, 0.111, 0.21, 0.262],
	[0.042, 0.032, -0.003, -0.013, 0.151, 0.293, 0.339],
	[0.07, 0.027, 0.02, 0.015, 0.143, 0.298, 0.364],
	[0.105, 0.06, 0.047, 0.095, 0.188, 0.348, 0.412],
	[0.03, 0.067, 0.052, 0.115, 0.298, 0.465, 0.557]
];
const USER_AREA = { x0: 17, x1: 267, y0: 17, y1: 287 };
const USER: PlanOptions = {
	...OPTIONS,
	bedWidth: 315,
	bedDepth: 312,
	rollWidth: 48,
	maxLayers: 6,
	tapeCost: 10,
	freedom: 'offset-and-tilt',
	region: USER_AREA
};

function user(): void {
	const grid = latticeGrid(USER_AREA, 7, 7);
	const heights = MESH.flat();
	console.log('rule | pieces | past mesh | mostly outside | tape m | outside m | RMS at mesh | s');
	const plans: Record<string, readonly Piece[]> = { 'no tape': [] };
	for (const name of NAMES) {
		const { strips, seconds } = plan(name, grid, heights, USER);
		plans[name] = strips;
		const t = tape(strips, grid, USER.rollWidth);
		const after = heights.map((z, i) => z + predictedRise(strips, grid.points[i], USER));
		const q = flatness(planeResidual(grid.points, after, USER.freedom));
		console.log(
			[
				name,
				t.pieces,
				t.over,
				t.mostlyOut,
				t.metres.toFixed(2),
				t.outside.toFixed(2),
				q.rms.toFixed(4),
				seconds.toFixed(1)
			].join(' | ')
		);
		if (name !== 'today') continue;
		for (const s of strips)
			console.log(
				`    X ${s.x0}..${s.x1} Y ${s.y0}..${s.y1} width ${s.stripWidth} share ${(share(s, grid) * 100).toFixed(0)}%`
			);
		console.log(`    metres outside in mostly-outside pieces: ${t.mostlyOutMetres.toFixed(2)}`);
		plans['cut: mostly-outside pieces left off'] = strips.filter((s) => share(s, grid) >= 0.5);
		plans['cut: all pieces trimmed to mesh'] = strips.map((s) => clip(s, grid));
	}
	assumed(plans, grid, heights);
}

/** The user's plans on two *assumed* beds: the mesh continued past itself. */
function assumed(plans: Record<string, readonly Piece[]>, grid: Grid, heights: number[]): void {
	const points = dense(USER.bedWidth, USER.bedDepth);
	for (const [label, gain] of Object.entries({ 'slope goes on': 1, 'bed holds flat': 0 })) {
		const truth = reader(extend(grid, heights, USER, gain));
		console.log(`\nassumed: ${label}\nrule | RMS in | RMS out | RMS all | P-V all | P-V out`);
		for (const [name, strips] of Object.entries(plans)) {
			const q = judge(truth, strips, USER, points, grid);
			console.log(
				[name, ...[q.in, q.out, q.all, q.pv, q.pvOut].map((v) => v.toFixed(3))].join(' | ')
			);
		}
	}
}

/**
 * Real heights only: plan from the inner 5 × 5 points of the user's mesh and compare with all 7 × 7.
 * The surface between points is taken as bilinear.
 */
function holdout(): void {
	const full = latticeGrid(USER_AREA, 7, 7);
	const heights = MESH.flat();
	const inner = heights.filter((_, i) => i % 7 > 0 && i % 7 < 6 && i > 6 && i < 42);
	const area5 = {
		x0: full.points[1][0],
		x1: full.points[5][0],
		y0: full.points[7][1],
		y1: full.points[35][1]
	};
	const grid = latticeGrid(area5, 5, 5);
	const ring = full.points.map((_, i) => !(i % 7 > 0 && i % 7 < 6 && i > 6 && i < 42));
	for (const [label, gain] of Object.entries({ 'slope on': 1, 'held flat': 0 })) {
		const bed = { ...USER, bedWidth: area5.x1 + 45, bedDepth: area5.y1 + 45 };
		const guess = extend(grid, inner, bed, gain);
		const at = reader(guess);
		const error = full.points.flatMap((p, i) => (ring[i] ? [at(...p) - heights[i]] : []));
		console.log(
			`${label}: guess of the 24 held-out heights, RMS error ${rms(error).toFixed(3)} mm`
		);
	}
	console.log('rule | pieces | tape m | RMS inner 25 | RMS held-out 24 | RMS all 49 | P-V all');
	for (const name of ['no tape', ...NAMES]) {
		const strips = name === 'no tape' ? [] : plan(name, grid, inner, USER).strips;
		const z = full.points.map((p, i) => heights[i] + predictedRise(strips, p, USER));
		const plane = fitPlane(
			full.points.filter((_, i) => !ring[i]),
			z.filter((_, i) => !ring[i])
		);
		const r = z.map((v, i) => v - plane(...full.points[i]));
		const t = tape(strips, grid, USER.rollWidth);
		console.log(
			[
				name,
				t.pieces,
				t.metres.toFixed(2),
				rms(r.filter((_, i) => !ring[i])).toFixed(4),
				rms(r.filter((_, i) => ring[i])).toFixed(4),
				rms(r).toFixed(4),
				flatness(r).pv.toFixed(3)
			].join(' | ')
		);
	}
}

// --- simulated beds ----------------------------------------------------------

const TRUTHS: Record<string, (x: number, y: number) => number> = {
	...BEDS,
	// Against the rules' hope: low just inside the measured edge and up again beyond it.
	trough: (x, y) =>
		-0.15 * Math.exp(-(((x - 195) / 22) ** 2)) - 0.15 * Math.exp(-(((y - 195) / 22) ** 2))
};

function sim(shard: number, shards: number, out: string): void {
	const points = dense(235, 235);
	let job = 0;
	for (const [bed, truth] of Object.entries(TRUTHS))
		for (const margin of [15, 30, 50])
			for (const side of ['right', 'back', 'round'])
				for (const seed of [1, 2]) {
					if (job++ % shards !== shard) continue;
					const low = side === 'round' ? margin : EDGE;
					const region = {
						x0: low,
						y0: low,
						x1: 235 - (side === 'back' ? EDGE : margin),
						y1: 235 - (side === 'right' ? EDGE : margin)
					};
					const grid = latticeGrid(region, 7, 7);
					const random = rng(seed * 1000 + job);
					const heights = grid.points.map(([x, y]) => truth(x, y) + OPTIONS.noise * normal(random));
					const options: PlanOptions = { ...OPTIONS, freedom: 'offset-and-tilt' };
					const write = (rule: string, strips: readonly Piece[], seconds: number) =>
						appendFileSync(
							out,
							JSON.stringify({
								bed,
								margin,
								side,
								seed,
								rule,
								seconds,
								...tape(strips, region, options.rollWidth),
								...judgeBoth(truth, strips, points, region, options)
							}) + '\n'
						);
					write('no tape', [], 0);
					for (const name of NAMES) {
						const { strips, seconds } = plan(name, grid, heights, options);
						write(name, strips, seconds);
						if (name !== 'today') continue;
						// Today's plan altered without planning again, to tell the two kinds apart.
						write(
							'cut: mostly-outside pieces left off',
							strips.filter((s) => share(s, region) >= 0.5),
							seconds
						);
						write(
							'cut: all pieces trimmed to mesh',
							strips.map((s) => clip(s, region)).filter((s) => area(s) > 0),
							seconds
						);
						write(
							'cut: only running-on pieces trimmed',
							strips.map((s) => (share(s, region) >= 0.5 ? clip(s, region) : s)),
							seconds
						);
					}
				}
}

interface Row {
	bed: string;
	margin: number;
	side: string;
	seed: number;
	rule: string;
	[key: string]: number | string;
}

function report(files: string[]): void {
	const rows: Row[] = files.flatMap((f) =>
		readFileSync(f, 'utf8')
			.trim()
			.split('\n')
			.map((l) => JSON.parse(l))
	);
	const id = (r: Row) => `${r.bed}|${r.margin}|${r.side}|${r.seed}`;
	const today = new Map(rows.filter((r) => r.rule === 'today').map((r) => [id(r), r]));
	const rules = [...new Set(rows.map((r) => r.rule))];
	const mean = (list: Row[], k: string) => list.reduce((t, r) => t + Number(r[k]), 0) / list.length;
	const table = (title: string, filter: (r: Row) => boolean) => {
		const cases = rows.filter((r) => r.rule === 'today' && filter(r)).length;
		console.log(`\n## ${title} (${cases} cases)`);
		console.log(
			'rule | RMS in | RMS out | RMS all | P-V all | P-V out | off: in | off: out | off: all | pieces | metres | outside m | past | mostly out | all: better/worse | s'
		);
		for (const rule of rules) {
			const list = rows.filter((r) => r.rule === rule && filter(r));
			const change = list.map((r) => Number(r.all) - Number(today.get(id(r))!.all));
			const n = [
				...['in', 'out', 'all', 'pv', 'pvOut', 'offIn', 'offOut', 'offAll'].map((k) =>
					mean(list, k).toFixed(4)
				),
				mean(list, 'pieces').toFixed(1),
				mean(list, 'metres').toFixed(2),
				mean(list, 'outside').toFixed(2),
				mean(list, 'over').toFixed(1),
				mean(list, 'mostlyOut').toFixed(1),
				`${change.filter((d) => d < -0.001).length}/${change.filter((d) => d > 0.001).length}`,
				mean(list, 'seconds').toFixed(2)
			];
			console.log([rule, ...n].join(' | '));
		}
	};
	table('All', () => true);
	const none = new Map(rows.filter((r) => r.rule === 'no tape').map((r) => [id(r), r]));
	console.log('\n## Harm: cases worse than no tape by over 0.001 mm (worst excess)');
	console.log('rule | RMS out | P-V out | RMS all | off: out');
	for (const rule of rules.filter((r) => r !== 'no tape')) {
		const harm = (k: string) => {
			const excess = rows
				.filter((r) => r.rule === rule)
				.map((r) => Number(r[k]) - Number(none.get(id(r))![k]));
			return `${excess.filter((d) => d > 0.001).length} (${Math.max(0, ...excess).toFixed(3)})`;
		};
		console.log([rule, harm('out'), harm('pvOut'), harm('all'), harm('offOut')].join(' | '));
	}
	for (const margin of [15, 30, 50]) table(`Margin ${margin} mm`, (r) => r.margin === margin);
	for (const side of ['right', 'back', 'round']) table(`Side ${side}`, (r) => r.side === side);
	for (const bed of Object.keys(TRUTHS)) table(`Bed ${bed}`, (r) => r.bed === bed);
}

/** Does a rule change any plan on a bed measured up to the 3 mm the probe keeps clear? */
function same(): void {
	const counts: Record<string, number> = {};
	let total = 0;
	for (const freedom of ['offset', 'offset-and-tilt'] as const)
		for (const name of CASES) {
			const { grid, heights } = loadCase(name);
			const options: PlanOptions = { ...OPTIONS, freedom, region: REGION };
			const key = (rule: string) => JSON.stringify(plan(rule, grid, heights, options).strips);
			const today = key('today');
			total++;
			for (const rule of NAMES) counts[rule] = (counts[rule] ?? 0) + Number(key(rule) === today);
		}
	for (const [rule, n] of Object.entries(counts)) console.log(`${rule}: ${n}/${total} identical`);
}

const [mode, ...args] = process.argv.slice(2);
if (mode === 'user') user();
else if (mode === 'holdout') holdout();
else if (mode === 'same') same();
else if (mode === 'sim') sim(Number(args[0]), Number(args[1]), args[2]);
else report(args);
