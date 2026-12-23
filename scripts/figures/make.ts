/**
 * @module `pnpm figures`: draws `docs/assets/figures/` from the real domain code and the demo's warped
 * bed, in a light and a dark variant each. Prints the numbers the docs quote.
 */
import { writeFile } from 'node:fs/promises';
import { probeReach } from '../../src/lib/domain/geometry.ts';
import { flatness, fitPlane, planeResidual } from '../../src/lib/domain/plane.ts';
import { planStrips, type PlanOptions } from '../../src/lib/domain/planner.ts';
import { lineScanPoints, measurementGrid } from '../../src/lib/domain/sampling.ts';
import { screwAdjustments } from '../../src/lib/domain/screws.ts';
import {
	finishLineScan,
	recordMeasurement,
	startLineScan
} from '../../src/lib/domain/session/measurements.ts';
import { replan } from '../../src/lib/domain/session/fitting.ts';
import { placePiece } from '../../src/lib/domain/session/pieces.ts';
import { createSession, tapeModelOf } from '../../src/lib/domain/session/state.ts';
import { DEFAULT_SETTINGS as settings } from '../../src/lib/domain/settings.ts';
import { buildStripCandidates } from '../../src/lib/domain/strip-candidates.ts';
import { predictedRise } from '../../src/lib/domain/tape-model.ts';
import { TRUE_MODEL } from '../../src/lib/domain/testing/synthetic-bed.ts';
import type { Point, Rect } from '../../src/lib/domain/types.ts';
import { createBed } from '../demo/bed.ts';
import {
	BLUE,
	GREEN,
	ORANGE,
	PURPLE,
	RED,
	THEMES,
	bedView,
	chart,
	document,
	dot,
	line,
	polyline,
	text,
	type Theme
} from './svg.ts';

const OUT = 'docs/assets/figures';
const mm = (value: number) => value.toFixed(3);
const range = (from: number, to: number, step: number) =>
	Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

// ---- the story, told by the domain code ----

const bed = { width: settings.bedWidth, depth: settings.bedDepth };
const limits = { min: [0, 0, 0], max: [bed.width, bed.depth, 250] };
const reach = probeReach(settings, limits);
const grid = measurementGrid(settings, reach);
const probe = createBed();
const probeAll = (points: readonly Point[], tape: readonly Rect[] = []) =>
	points.map(([x, y]) => probe(x, y) + predictedRise(tape, [x, y], TRUE_MODEL));
const heights = probeAll(grid.points);

const measure = (heightsNow: number[]) => ({
	...grid,
	takenAt: 0,
	heights: heightsNow,
	bedTemperature: 0
});
const measured = replan(recordMeasurement(createSession(), 'grid', measure(heights)).state);

// Line scan across the first planned strip.
const first = measured.planned[0];
const scanPoints = lineScanPoints(first, reach);
let state = startLineScan(measured, scanPoints, probeAll(scanPoints), first.id);
state = placePiece(state, first.id);
const scanBefore = state.lineScan!.before;
const scanAfter = probeAll(scanPoints, state.placed);
state = replan(finishLineScan(state, scanAfter).state);
const calibrated = state;

// Place the rest of the new plan and measure again.
const predicted = calibrated.planSummary!.residual;
for (const { id } of calibrated.planned) state = placePiece(state, id);
const verifiedHeights = probeAll(grid.points, state.placed);
const verified = replan(recordMeasurement(state, 'grid', measure(verifiedHeights)).state);

const flat = planeResidual(grid.points, heights, 'offset');
const untilted = planeResidual(grid.points, heights, 'offset-and-tilt');

const options: PlanOptions = {
	height: settings.tapeHeight,
	bridgingLength: settings.bridgingLength,
	rollWidth: settings.tapeWidth,
	bedWidth: bed.width,
	bedDepth: bed.depth,
	maxLayers: settings.maxLayers,
	freedom: 'offset-and-tilt',
	step: settings.placementStep,
	maxStrips: 25,
	noise: settings.probeNoise,
	tapeCost: settings.tapeCost,
	region: grid
};
const planWith = (maxStrips: number, noise = options.noise) =>
	planStrips(grid.points, heights, [], { ...options, maxStrips, noise });
const plan = planWith(options.maxStrips);
const stopsAt = plan.strips.length;
const steps = range(0, stopsAt + 4, 1).map((k) => ({
	k,
	...planWith(k, k > stopsAt ? 0 : options.noise)
}));
const candidates = buildStripCandidates(options);

// ---- the figures ----

/** Raw frames with an example probe offset, and the raw height map. */
function measureFigure(theme: Theme): string {
	const example = { ...settings, probeOffsetX: -40, probeOffsetY: -10 };
	const box = probeReach(example, limits);
	const left = bedView(40, 60, 300);
	const right = bedView(420, 60, 300);
	const nozzle = [150, 120];
	const tip = [nozzle[0] + example.probeOffsetX, nozzle[1] + example.probeOffsetY];
	const raw = flatness(heights);
	const limit = Math.max(-raw.min, raw.max);
	return document(
		theme,
		760,
		420,
		'Probe reach and the measured height map',
		text(40, 32, 'Where the probe can go', theme.ink, { bold: true }) +
			left.outline(theme) +
			left.rect(box, `fill="${BLUE}22" stroke="${theme.ink}" stroke-dasharray="7 5"`) +
			line(left.at(nozzle), left.at(tip), theme.ink) +
			dot(left.at(nozzle), RED, 7) +
			dot(left.at(tip), GREEN, 7) +
			text(left.at(nozzle)[0] + 10, left.at(nozzle)[1] - 6, 'nozzle', theme.ink) +
			text(left.at(tip)[0] - 10, left.at(tip)[1] + 20, 'probe', theme.ink, { anchor: 'end' }) +
			text(
				40,
				382,
				`Dashed: probe reach with an example offset of X${example.probeOffsetX} Y${example.probeOffsetY}.`,
				theme.muted,
				{ size: 12 }
			) +
			text(40, 400, 'Bed mm start at the plate’s left front corner.', theme.muted, { size: 12 }) +
			text(420, 32, `Raw heights, ${grid.columns} × ${grid.rows} points`, theme.ink, {
				bold: true
			}) +
			right.heat(grid, heights, limit) +
			grid.points.map((point) => dot(right.at(point), '#000', 1.3)).join('') +
			right.outline(theme) +
			text(420, 382, `Blue is low, red is high (±${mm(limit)} mm).`, theme.muted, { size: 12 })
	);
}

function planeFigure(theme: Theme): string {
	const panels = [
		['As probed', heights],
		['Offset removed', flat],
		['Offset and tilt (default)', untilted]
	] as const;
	const limit = Math.max(...panels.map(([, v]) => Math.max(...Array.from(v, Math.abs))));
	return document(
		theme,
		760,
		330,
		'Removing the reference plane',
		panels
			.map(([title, values], i) => {
				const view = bedView(20 + i * 250, 44, 220);
				const { rms, pv } = flatness(values);
				return (
					text(20 + i * 250, 28, title, theme.ink, { bold: true }) +
					view.heat(grid, values, limit) +
					view.outline(theme) +
					text(20 + i * 250, 288, `RMS ${mm(rms)} mm`, theme.ink) +
					text(20 + i * 250, 308, `peak to peak ${mm(pv)} mm`, theme.ink)
				);
			})
			.join('')
	);
}

function tapeModelFigure(theme: Theme): string {
	const strip = { x0: 100, x1: 148, y0: -1000, y1: 1000 };
	const model = { height: settings.tapeHeight, bridgingLength: settings.bridgingLength };
	const top = 3.4 * model.height;
	const plot = chart(
		theme,
		{ left: 70, top: 70, width: 660, height: 220 },
		{ min: 0, max: 248, ticks: range(0, 240, 40), label: 'mm across the strip' },
		{ min: -0.01, max: top, ticks: range(0, 0.15, 0.05), label: 'rise of the plate, mm' }
	);
	const colours = [BLUE, ORANGE, GREEN];
	return document(
		theme,
		760,
		380,
		'How a strip of tape raises the plate',
		text(
			30,
			28,
			`One 48 mm strip, h = ${mm(model.height)} mm per layer, ℓ = ${model.bridgingLength} mm`,
			theme.ink,
			{ bold: true }
		) +
			plot.axes +
			`<rect x="${plot.at(strip.x0, 0)[0]}" y="${plot.at(0, 0)[1]}" width="${plot.at(strip.x1, 0)[0] - plot.at(strip.x0, 0)[0]}" height="8" fill="${ORANGE}"/>` +
			text(plot.at(124, 0)[0], plot.at(0, 0)[1] + 7, 'tape', theme.ink, {
				anchor: 'middle',
				size: 11
			}) +
			[1, 2, 3]
				.map((layers) => {
					const stack = Array.from({ length: layers }, () => strip);
					const curve = range(0, 248, 2).map((x) =>
						plot.at(x, predictedRise(stack, [x, 0], model))
					);
					const peak = predictedRise(stack, [124, 0], model);
					return (
						polyline(curve, colours[layers - 1]) +
						line(
							plot.at(strip.x0, layers * model.height),
							plot.at(strip.x1, layers * model.height),
							colours[layers - 1],
							'stroke-dasharray="4 4"'
						) +
						text(
							plot.at(178, 0)[0],
							70 + (3 - layers) * 20 + 10,
							`━ ${layers} layer${layers > 1 ? 's' : ''}: ${mm(peak)} of ${mm(layers * model.height)} mm`,
							colours[layers - 1],
							{ size: 13 }
						)
					);
				})
				.join('') +
			text(
				30,
				366,
				'Dashed: the tape’s own height. The plate bridges the step, so it rises less and further out.',
				theme.muted,
				{ size: 12 }
			)
	);
}

function candidatesFigure(theme: Theme): string {
	const view = bedView(30, 50, 320);
	const along = (s: Rect) => (s.x1 - s.x0 >= s.y1 - s.y0 ? 'left ↔ right' : 'front ↔ back');
	const sample = [
		{ x0: 10, x1: 58, y0: 30, y1: 180, colour: BLUE },
		{ x0: 90, x1: 210, y0: 40, y1: 88, colour: ORANGE },
		{ x0: 100, x1: 124, y0: 110, y1: 215, colour: GREEN },
		{ x0: 135, x1: 225, y0: 150, y1: 174, colour: PURPLE }
	].map(({ colour, ...wanted }) => {
		// The nearest strip that really is in the dictionary.
		const distance = (s: Rect) =>
			Math.abs(s.x0 - wanted.x0) +
			Math.abs(s.x1 - wanted.x1) +
			Math.abs(s.y0 - wanted.y0) +
			Math.abs(s.y1 - wanted.y1);
		const strip = candidates.reduce((best, s) => (distance(s) < distance(best) ? s : best));
		return { strip, colour };
	});
	const counts = [settings.tapeWidth, settings.tapeWidth / 2].map(
		(width) => [width, candidates.filter((s) => s.stripWidth === width).length] as const
	);
	return document(
		theme,
		760,
		400,
		'A few of the candidate strips',
		text(30, 30, 'Four of the candidates', theme.ink, { bold: true }) +
			view.outline(theme) +
			sample
				.map(({ strip, colour }) =>
					view.rect(strip, `fill="${colour}66" stroke="${colour}" stroke-width="2"`)
				)
				.join('') +
			text(390, 80, candidates.length.toLocaleString('en-GB'), theme.ink, {
				size: 48,
				bold: true
			}) +
			text(390, 108, 'strips that can really be cut and stuck', theme.muted) +
			counts
				.map(([width, count], i) =>
					text(390, 150 + i * 22, `${width} mm wide: ${count.toLocaleString('en-GB')}`, theme.ink)
				)
				.join('') +
			sample
				.map(({ strip, colour }, i) =>
					text(
						390,
						220 + i * 22,
						`■ ${Math.max(strip.x1 - strip.x0, strip.y1 - strip.y0)} × ${strip.stripWidth} mm, ${along(strip)}`,
						colour
					)
				)
				.join('') +
			text(390, 330, `Lengths and positions every ${settings.placementStep} mm.`, theme.muted, {
				size: 13
			}) +
			text(390, 350, `At most ${settings.maxLayers} layers anywhere.`, theme.muted, { size: 13 })
	);
}

function stepsFigure(theme: Theme): string {
	const shown = [...new Set([0, 1, 2, 3, 5, 7, stopsAt].filter((k) => k <= stopsAt))];
	const panels = shown.length > 6 ? [...shown.slice(0, 5), stopsAt] : shown;
	const limit = Math.max(...Array.from(untilted, Math.abs));
	return document(
		theme,
		760,
		580,
		'What is left to flatten as strips are added',
		panels
			.map((k, i) => {
				const [left, top] = [20 + (i % 3) * 250, 40 + Math.floor(i / 3) * 285];
				const view = bedView(left, top, 220);
				const step = steps[k];
				return (
					text(left, top - 12, k ? `${k} strip${k > 1 ? 's' : ''}` : 'No tape', theme.ink, {
						bold: true
					}) +
					view.heat(grid, step.residual, limit, 6) +
					step.strips
						.map((s) => view.rect(s, 'fill="none" stroke="#000" stroke-width="1.2"'))
						.join('') +
					view.outline(theme) +
					text(left, top + 240, `RMS ${mm(step.after.rms)} mm`, theme.ink, { size: 13 })
				);
			})
			.join('')
	);
}

const sumOfSquares = (values: ArrayLike<number>) =>
	Array.from(values).reduce((s, v) => s + v * v, 0);
const threshold = grid.points.length * options.noise ** 2;

function convergenceFigure(theme: Theme): string {
	const last = steps.at(-1)!.k;
	const x = { min: 0, max: last + 0.5, ticks: range(0, last, 1), label: 'strips allowed' };
	const rmsTop = Math.ceil(steps[0].after.rms * 100) / 100;
	const rms = chart(theme, { left: 70, top: 60, width: 660, height: 180 }, x, {
		min: 0,
		max: rmsTop,
		ticks: range(0, rmsTop, rmsTop / 3),
		label: 'RMS left, mm',
		digits: 3
	});
	const gains = steps
		.slice(1)
		.map((step, i) => sumOfSquares(steps[i].residual) - sumOfSquares(step.residual));
	const decades = [-4, -3, -2, -1, 0];
	const log = (v: number) => Math.log10(Math.max(v, 1e-4));
	const gain = chart(theme, { left: 70, top: 330, width: 660, height: 160 }, x, {
		min: -4,
		max: 0,
		ticks: [],
		label: ''
	});
	const curve = (from: number, to: number) =>
		steps.slice(from, to + 1).map((s) => rms.at(s.k, s.after.rms));
	return document(
		theme,
		760,
		540,
		'Flatness against the number of strips, and where the planner stops',
		rms.axes +
			polyline(curve(0, stopsAt), BLUE) +
			polyline(curve(stopsAt, last), BLUE, 'stroke-width="2" stroke-dasharray="5 5"') +
			steps
				.map((s) => dot(rms.at(s.k, s.after.rms), s.k > stopsAt ? theme.muted : BLUE, 4))
				.join('') +
			line(rms.at(stopsAt, 0), rms.at(stopsAt, rmsTop), RED, 'stroke-dasharray="3 4"') +
			text(rms.at(stopsAt, rmsTop)[0] - 8, 74, `the planner stops at ${stopsAt}`, RED, {
				anchor: 'end'
			}) +
			gain.axes +
			decades
				.map(
					(d) =>
						line(gain.at(0, d), gain.at(last + 0.5, d), theme.grid) +
						text(62, gain.at(0, d)[1] + 4, `1e${d}`, theme.muted, { size: 12, anchor: 'end' })
				)
				.join('') +
			text(
				30,
				300,
				'Improvement from one more strip (drop in the sum of squares, mm², log scale)',
				theme.muted,
				{ size: 13 }
			) +
			gains
				.map((value, i) => {
					const [px, py] = gain.at(i + 1, log(value));
					return `<rect x="${px - 11}" y="${py}" width="22" height="${gain.at(0, -4)[1] - py}" fill="${i + 1 > stopsAt ? theme.muted : BLUE}"/>`;
				})
				.join('') +
			line(
				gain.at(0, log(threshold)),
				gain.at(last + 0.5, log(threshold)),
				RED,
				'stroke-width="2"'
			) +
			text(
				720,
				gain.at(0, log(threshold))[1] - 6,
				`noise threshold ${grid.points.length} × ${options.noise}²`,
				RED,
				{ anchor: 'end', size: 12 }
			)
	);
}

function calibrateFigure(theme: Theme): string {
	// As the app's line plot: the mean difference (homing) is removed for display.
	const along = scanPoints.map(([x, y]) => (scanPoints[0][1] === y ? x : y));
	const rise = scanAfter.map((v, i) => v - scanBefore[i]);
	const model = tapeModelOf(calibrated);
	const guess = { height: settings.tapeHeight, bridgingLength: settings.bridgingLength };
	const piece = calibrated.placed;
	const fit = scanPoints.map((p) => predictedRise(piece, p, model));
	const offset = rise.reduce((s, v, i) => s + v - fit[i], 0) / rise.length;
	const plot = chart(
		theme,
		{ left: 70, top: 70, width: 660, height: 220 },
		{
			min: 0,
			max: Math.ceil(along.at(-1)! / 20) * 20,
			ticks: range(0, along.at(-1)!, 20).filter((t) => t <= along.at(-1)!),
			label: 'mm from the left edge'
		},
		{ min: -0.02, max: 0.08, ticks: range(0, 0.08, 0.02), label: 'measured rise, mm' }
	);
	return document(
		theme,
		760,
		370,
		'Line scan across the first strip and the fitted model',
		text(30, 28, 'Line scan across the first strip', theme.ink, { bold: true }) +
			plot.axes +
			polyline(
				scanPoints.map((p, i) => plot.at(along[i], predictedRise(piece, p, guess))),
				theme.muted,
				'stroke-width="2" stroke-dasharray="6 5"'
			) +
			polyline(
				fit.map((v, i) => plot.at(along[i], v)),
				ORANGE
			) +
			rise.map((v, i) => dot(plot.at(along[i], v - offset), BLUE, 4)).join('') +
			text(470, 92, '● measured (after − before)', BLUE, { size: 13 }) +
			text(470, 112, `━ fitted: h = ${mm(model.height)}, ℓ = ${model.bridgingLength} mm`, ORANGE, {
				size: 13
			}) +
			text(
				470,
				132,
				`┅ first guess: h = ${mm(guess.height)}, ℓ = ${guess.bridgingLength} mm`,
				theme.muted,
				{ size: 13 }
			)
	);
}

function verifyFigure(theme: Theme): string {
	const after = planeResidual(grid.points, verifiedHeights, 'offset-and-tilt');
	const limit = Math.max(...Array.from(untilted, Math.abs));
	const views = [
		['Predicted', predicted],
		['Measured after taping', after]
	] as const;
	const edge = Math.ceil(limit * 10) / 10;
	const plot = chart(
		theme,
		{ left: 540, top: 60, width: 190, height: 190 },
		{ min: -edge, max: edge, ticks: [-edge, 0, edge], label: 'predicted, mm' },
		{ min: -edge, max: edge, ticks: [-edge, 0, edge], label: 'measured, mm', digits: 1 }
	);
	return document(
		theme,
		760,
		320,
		'Predicted against measured after placing the strips',
		views
			.map(([title, values], i) => {
				const view = bedView(20 + i * 230, 44, 205);
				return (
					text(20 + i * 230, 28, title, theme.ink, { bold: true }) +
					view.heat(grid, values, limit) +
					view.outline(theme) +
					text(20 + i * 230, 274, `RMS ${mm(flatness(values).rms)} mm`, theme.ink)
				);
			})
			.join('') +
			plot.axes +
			line(plot.at(-edge, -edge), plot.at(edge, edge), theme.muted, 'stroke-dasharray="4 4"') +
			Array.from(predicted, (v, i) => dot(plot.at(v, after[i]), BLUE, 2.2)).join('')
	);
}

// Example screws; the plane and the turns come from the domain.
const screws = [
	{ name: 'front left', x: 30, y: 30 },
	{ name: 'front right', x: 205, y: 30 },
	{ name: 'back right', x: 205, y: 205 },
	{ name: 'back left', x: 30, y: 205 }
];
const plane = fitPlane(grid.points, heights);
const turns = screwAdjustments(screws, plane, settings.threadPitch, settings.clockwiseRaises);

function screwsFigure(theme: Theme): string {
	const view = bedView(30, 40, 300);
	const planeHeights = grid.points.map(([x, y]) => plane(x, y));
	const tilt = planeResidual(grid.points, planeHeights, 'offset');
	return document(
		theme,
		760,
		370,
		'Screw turns that remove the tilt',
		view.heat(grid, tilt, Math.max(...Array.from(tilt, Math.abs))) +
			view.outline(theme) +
			screws
				.map(({ x, y }, i) => {
					const [px, py] = view.at([x, y]);
					return (
						`<circle cx="${px}" cy="${py}" r="12" fill="${i ? '#fff' : '#ffc400'}" stroke="#000" stroke-width="2"/>` +
						text(px, py + 5, String(i + 1), '#000', { anchor: 'middle', bold: true })
					);
				})
				.join('') +
			text(
				370,
				60,
				`Tilt of the fitted plane; M3 screws, ${settings.threadPitch} mm per turn`,
				theme.ink,
				{ bold: true }
			) +
			turns
				.map(
					(turn, i) =>
						text(370, 105 + i * 44, `${i + 1}  ${turn.name}`, theme.ink, { bold: true }) +
						text(
							370,
							125 + i * 44,
							i
								? `${turn.rise > 0 ? 'raise' : 'lower'} ${mm(Math.abs(turn.rise))} mm: ${turn.degrees}° ${turn.direction}`
								: 'reference, never turned',
							theme.muted
						)
				)
				.join('') +
			text(370, 310, 'Seen from above.', theme.muted, { size: 13 })
	);
}

const figures = {
	measure: measureFigure,
	plane: planeFigure,
	'tape-model': tapeModelFigure,
	candidates: candidatesFigure,
	'plan-steps': stepsFigure,
	convergence: convergenceFigure,
	calibrate: calibrateFigure,
	verify: verifyFigure,
	screws: screwsFigure
};
for (const [name, draw] of Object.entries(figures))
	for (const [variant, theme] of Object.entries(THEMES))
		await writeFile(`${OUT}/${name}-${variant}.svg`, draw(theme));

console.log({
	reach,
	raw: flatness(heights),
	flat: flatness(flat),
	untilted: flatness(untilted),
	candidates: candidates.length,
	stopsAt,
	plan: [plan.before.rms, plan.after.rms, plan.before.pv, plan.after.pv],
	scanPoints: scanPoints.length,
	fitted: calibrated.fitted,
	verified: [
		flatness(predicted).rms,
		flatness(planeResidual(grid.points, verifiedHeights, 'offset-and-tilt')).rms
	],
	replanned: verified.planned.length,
	refitted: verified.fitted,
	turns
});
