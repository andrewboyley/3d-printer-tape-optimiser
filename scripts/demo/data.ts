/**
 * @module Everything the demo video shows about the bed, worked out by the app's own domain code on the
 * app's example mesh ("try an example"): plan, four strips, measure again, the rest, measure again.
 * What the tape "really" does is the simulation the tests use. Writes `demo/build/data.js`.
 */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { exampleMeshText } from '../../src/lib/domain/example-mesh.ts';
import { parseMeshText } from '../../src/lib/domain/mesh-text.ts';
import { fitPlane, flatness, planeResidual } from '../../src/lib/domain/plane.ts';
import { latticeGrid } from '../../src/lib/domain/sampling.ts';
import { replan } from '../../src/lib/domain/session/fitting.ts';
import { recordMeasurement } from '../../src/lib/domain/session/measurements.ts';
import { overlaps, placePiece } from '../../src/lib/domain/session/pieces.ts';
import {
	createSession,
	planeFreedomOf,
	tapeModelOf,
	type SessionState
} from '../../src/lib/domain/session/state.ts';
import { DEFAULT_SETTINGS as settings } from '../../src/lib/domain/settings.ts';
import { predictedRise } from '../../src/lib/domain/tape-model.ts';
import { TRUE_MODEL } from '../../src/lib/domain/testing/synthetic-bed.ts';
import type { Piece, Point } from '../../src/lib/domain/types.ts';
import { interpolate } from '../../src/lib/ui/view-model/height-map.ts';
import { STRIPS_BEFORE_REMEASURE } from '../../src/lib/ui/view-model/steps.ts';
import { groupStrips, PLACED_COLOUR } from '../../src/lib/ui/view-model/strips.ts';
import { tracePlan } from './search.ts';

/** Samples per side of the drawn surface. */
const SAMPLES = 118;

const bed = { width: settings.bedWidth, depth: settings.bedDepth };
const mesh = parseMeshText(exampleMeshText({ ...settings, originX: 0, originY: 0 }));
const [x0, y0] = mesh.meshMin!;
const [x1, y1] = mesh.meshMax!;
const columns = mesh.matrix[0].length;
const grid = latticeGrid({ x0, x1, y0, y1 }, columns, mesh.matrix.length);
const bare = mesh.matrix.flat();
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * The surface as the app's map shows it with this much rise under the bare mesh: offset and tilt
 * removed, flat beyond the probed area.
 */
function surfaceOf(rise: (point: Point) => number) {
	const heights = grid.points.map((point, i) => bare[i] + rise(point));
	const plane = fitPlane(grid.points, heights);
	const surface = Array.from({ length: SAMPLES * SAMPLES }, (_, i) => {
		const x = ((i % SAMPLES) / (SAMPLES - 1)) * bed.width;
		const y = (Math.floor(i / SAMPLES) / (SAMPLES - 1)) * bed.depth;
		const inside: Point = [clamp(x, x0, x1), clamp(y, y0, y1)];
		const z = interpolate({ grid, values: bare }, ...inside)! + rise([x, y]);
		return Math.round((z - plane(...inside)) * 1e5) / 1e5;
	});
	return {
		heights,
		surface,
		gap: flatness(planeResidual(grid.points, heights, 'offset-and-tilt')).pv
	};
}

/** Measures the bed with what is stuck under it, and lets the app plan from that. */
function measure(state: SessionState) {
	const rise = (point: Point) => predictedRise(state.placed, point, TRUE_MODEL);
	const seen = surfaceOf(rise);
	const measurement = { ...grid, takenAt: 0, heights: seen.heights, bedTemperature: 0 };
	return { ...seen, state: replan(recordMeasurement(state, 'grid', measurement).state) };
}

const stick = (state: SessionState, pieces: readonly Piece[]) =>
	pieces.reduce((next, { id }) => placePiece(next, id), state);

const before = measure(createSession());
const first = before.state.planned.filter((piece) => piece.number <= STRIPS_BEFORE_REMEASURE);
const halfway = measure(stick(before.state, first));
const second = halfway.state.planned;
const after = measure(stick(halfway.state, second));

const pieces = [...first, ...second];
const levels: number[] = [];
for (const [i, piece] of pieces.entries())
	levels.push(
		Math.max(
			0,
			...pieces.slice(0, i).map((under, k) => (overlaps(under, piece) ? levels[k] + 1 : 0))
		)
	);
const strips = [first, second].flatMap((batch, round) =>
	groupStrips([], batch).planned.map(({ rect, items, colour }) => ({
		round,
		number: items[0].number,
		colour,
		x0: rect.x0,
		x1: rect.x1,
		y0: rect.y0,
		y1: rect.y1,
		levels: items.map((item) => levels[pieces.indexOf(item)])
	}))
);

assert.deepEqual(
	strips.map((strip) => strip.number),
	strips.map((_, i) => i + 1),
	'strips are numbered in sticking order'
);
assert.ok(after.gap < halfway.gap && halfway.gap < before.gap, 'each round is flatter');
assert.equal(after.state.planned.length, 0, 'the story ends where the app has nothing to add');

// The search behind the first plan, run again with the app's options and watched.
const search = await tracePlan(grid.points, before.heights, {
	...tapeModelOf(createSession()),
	rollWidth: settings.tapeWidth,
	bedWidth: settings.bedWidth,
	bedDepth: settings.bedDepth,
	maxLayers: settings.maxLayers,
	freedom: planeFreedomOf(settings),
	step: settings.placementStep,
	// The app's own limit per plan.
	maxStrips: 25,
	noise: settings.probeNoise,
	tapeCost: settings.tapeCost,
	pieceCost: settings.pieceCost,
	allowHalfWidth: settings.allowHalfWidth,
	region: grid
});
assert.deepEqual(
	search.plan.strips.map((strip) => [strip.x0, strip.x1, strip.y0, strip.y1]),
	before.state.planned.map((strip) => [strip.x0, strip.x1, strip.y0, strip.y1]),
	'the watched search is the one the app ran'
);

// What the planner predicts after each step of its search, with the tape figures it has then.
// Every addition is shown, but only every fourth swap, counted back from the last.
const guess = tapeModelOf(createSession());
const shownSteps = search.steps.filter(
	(step, i) => step.kind === 'add' || (search.steps.length - 1 - i) % 4 === 0
);
const steps = shownSteps.map(({ kind, chosen, gap, tried }) => {
	const predicted = surfaceOf((point) => predictedRise(chosen, point, guess));
	assert.ok(Math.abs(predicted.gap - gap) < 1e-9, 'the drawn surface is the predicted one');
	return { kind, chosen, tried, gap: gap.toFixed(2), surface: predicted.surface };
});

const states = [before, halfway, after];
const data = {
	candidates: search.candidates.toLocaleString('en-GB'),
	steps,
	bed,
	samples: SAMPLES,
	points: grid.points,
	columns,
	scale: Math.max(...before.surface.map(Math.abs)),
	surfaces: states.map((state) => state.surface),
	gaps: states.map((state) => state.gap.toFixed(2)),
	placedColour: PLACED_COLOUR,
	strips
};
await mkdir('demo/build', { recursive: true });
await writeFile('demo/build/data.js', `window.DEMO = ${JSON.stringify(data)};\n`);

console.log({
	search: {
		candidates: search.candidates,
		searches: search.searches,
		steps: search.steps.map((s) => `${s.kind} ${s.chosen.length} ${s.gap.toFixed(4)}`)
	},
	points: grid.points.length,
	gaps: states.map((state) => state.gap),
	shown: data.gaps,
	scale: data.scale,
	strips: strips.map(
		(s) => `${s.number}: ${s.x1 - s.x0} × ${s.y1 - s.y0} at ${s.x0},${s.y0} ×${s.levels.length}`
	)
});
