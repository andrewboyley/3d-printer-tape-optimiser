/**
 * Golden comparison with the original single-file planner, whose scripts are loaded unchanged from
 * `test-fixtures/original-index.html` and used as the reference oracle.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fitTapeModel } from './fit.ts';
import { planStrips, type PlanOptions } from './planner.ts';
import { measurementGrid } from './sampling.ts';
import { decodeSessionFile, encodeSession } from './session-codec.ts';
import { replan } from './session/fitting.ts';
import { recordMeasurement } from './session/measurements.ts';
import { placePiece, removePiece } from './session/pieces.ts';
import { createSession, screwPlan, type SessionState } from './session/state.ts';
import { changeSettings } from './settings.ts';
import { BED_POINTS, randomNoise, surfaceHeight, tapedHeights } from './testing/synthetic-bed.ts';

const html = readFileSync(
	new URL('../../../test-fixtures/original-index.html', import.meta.url),
	'utf8'
);
const script = (id: string) =>
	html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))![1];
const { Core, Session } = new Function(
	`${script('core')}${script('session')}; return { Core, Session };`
)();

const options: PlanOptions = {
	height: 0.05,
	bridgingLength: 30,
	rollWidth: 48,
	bedWidth: 315,
	bedDepth: 310,
	maxLayers: 4,
	freedom: 'offset-and-tilt',
	step: 10,
	maxStrips: 25,
	noise: 0.003,
	tapeCost: 0, // the original ignores how much tape it uses
	pieceCost: 0, // or how many pieces
	allowHalfWidth: true, // and always cuts half widths
	region: { x0: 10, x1: 265, y0: 10, y1: 300 }
};

const originalOptions = (o: PlanOptions) => ({
	h: o.height,
	l: o.bridgingLength,
	W: o.rollWidth,
	BW: o.bedWidth,
	BD: o.bedDepth,
	maxLayers: o.maxLayers,
	tilt: o.freedom === 'offset-and-tilt',
	step: o.step,
	maxPieces: o.maxStrips,
	noise: o.noise,
	region: o.region
});

const random = randomNoise();
const heights = BED_POINTS.map(([x, y]) => surfaceHeight(x, y) + 0.002 * random());
const existing = [{ x0: 0, x1: 48, y0: 0, y1: 300 }];

describe('planner and fit', () => {
	it.each<[string, Partial<PlanOptions>]>([
		['defaults', {}],
		['offset only, one layer', { freedom: 'offset', maxLayers: 1 }],
		['narrow roll, odd bed', { rollWidth: 25, bedWidth: 223, bedDepth: 217 }]
	])('matches the original exactly: %s', (_, change) => {
		const settings = { ...options, ...change };
		const original = Core.plan(BED_POINTS, heights, existing, originalOptions(settings));
		const ported = planStrips(BED_POINTS, heights, existing, settings);
		expect(ported.strips.map(({ stripWidth, ...rect }) => ({ ...rect, w: stripWidth }))).toEqual(
			original.pieces
		);
		expect(ported.before).toEqual(original.before);
		expect(ported.after).toEqual(original.after);
		expect(ported.residual).toEqual(original.e);
		expect(ported.candidateCount).toBe(original.candidates);

		const rise = tapedHeights(BED_POINTS, ported.strips).map((z, i) => z - heights[i]);
		const reference = Core.fit([{ points: BED_POINTS, dz: rise, added: original.pieces }]);
		expect(fitTapeModel([{ points: BED_POINTS, rise, added: ported.strips }])).toEqual({
			height: reference.h,
			bridgingLength: reference.l,
			rms: reference.rms,
			sampleCount: reference.n
		});
	});
});

describe('session', () => {
	it('saves the same data as the original after the same actions', () => {
		const box = { x0: 10, x1: 225, y0: 10, y1: 225 };
		const original = Session(null);
		original.set({
			tilt: true,
			screws: [
				{ name: 'a', x: 20, y: 30 },
				{ name: 'b', x: 200, y: 180 },
				{ name: 'c', x: 60, y: 200 }
			],
			screwsSet: true
		});
		let state: SessionState = createSession();
		state.settings = changeSettings(state.settings, {
			tapeCost: 0,
			allowTilt: true,
			screws: [
				{ name: 'a', x: 20, y: 30 },
				{ name: 'b', x: 200, y: 180 },
				{ name: 'c', x: 60, y: 200 }
			]
		});
		const grid = measurementGrid(state.settings, box);
		expect(grid.points).toEqual(original.gridPoints(box).pts);
		const now = () => tapedHeights(grid.points, state.placed);
		const measure = () => {
			original.addGrid('grid', original.gridPoints(box), now(), 0);
			const recorded = recordMeasurement(state, 'grid', {
				...grid,
				takenAt: 0,
				heights: now(),
				bedTemperature: 0
			});
			state = replan(recorded.state);
		};
		const place = () => {
			const { id } = state.planned[0];
			original.place(id);
			state = placePiece(state, id);
			return id;
		};

		measure();
		place();
		measure();
		place();
		measure();
		const last = place();
		original.remove(last);
		state = removePiece(state, last).state;
		measure();

		const comparable = (text: string) => {
			const file = JSON.parse(text);
			for (const measurement of file.grids) measurement.t = 0;
			delete file.settings.tapeCost; // the original has no such setting
			delete file.settings.pieceCost; // nor this
			delete file.settings.halfWidth; // nor this
			delete file.originalParams; // nor retained imported fit parameters
			// nor these records of what the plan was made with
			for (const key of ['inputs', 'basis', 'stuck']) delete file.planStats?.[key];
			for (const piece of [...file.placed, ...file.planned]) delete piece.num; // nor numbers
			for (const round of file.rounds) {
				delete round.baseline;
				delete round.after;
			} // nor retry links
			return file;
		};
		expect(comparable(encodeSession(state))).toEqual(comparable(original.export()));
		const back = Session(null);
		back.import(encodeSession(state)); // the original still opens our files
		expect(comparable(back.export())).toEqual(comparable(original.export()));
		const reloaded = decodeSessionFile(original.export()).state;
		expect(comparable(encodeSession(reloaded))).toEqual(comparable(original.export()));
		// The original always leaves its first screw alone, so compare each screw against ours.
		const [first, ...others] = screwPlan(state)!;
		const [originalFirst, ...originalOthers] = original.screwTurns();
		expect(first.name).toBe(originalFirst.name);
		expect(originalFirst.d).toBeCloseTo(0, 12);
		expect(others.map(({ name }) => name)).toEqual(['b', 'c']);
		for (const [i, { name, rise, turns }] of others.entries()) {
			expect(name).toBe(originalOthers[i].name);
			expect(rise - first.rise).toBeCloseTo(originalOthers[i].d, 12);
			expect(turns - first.turns).toBeCloseTo(originalOthers[i].turns, 12);
		}
	});
});
