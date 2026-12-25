import { describe, expect, it } from 'vitest';
import { fitTapeModel } from './fit.ts';
import { flatness, planeResidual } from './plane.ts';
import { planStrips, type PlanOptions } from './planner.ts';
import { BED_POINTS, randomNoise, surfaceHeight, TRUE_MODEL } from './testing/synthetic-bed.ts';
import { DEFAULT_SETTINGS } from './settings.ts';
import { predictedRise } from './tape-model.ts';
import type { Point, Rect } from './types.ts';

const OPTIONS: PlanOptions = {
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
	tapeCost: DEFAULT_SETTINGS.tapeCost,
	pieceCost: DEFAULT_SETTINGS.pieceCost,
	allowHalfWidth: DEFAULT_SETTINGS.allowHalfWidth,
	region: { x0: 10, x1: 265, y0: 10, y1: 300 }
};

const rms = (heights: readonly number[]) =>
	flatness(planeResidual(BED_POINTS, heights, 'offset-and-tilt')).rms;
const stickOn = (heights: readonly number[], strips: readonly Rect[]) =>
	heights.map((height, i) => height + predictedRise(strips, BED_POINTS[i], TRUE_MODEL));

const random = randomNoise();
const bare = BED_POINTS.map(([x, y]) => surfaceHeight(x, y) + 0.002 * random());
const first = planStrips(BED_POINTS, bare, [], OPTIONS);
const afterFirst = stickOn(bare, first.strips).map((height) => height + 0.002 * random() + 0.01);
const rise = afterFirst.map((height, i) => height - bare[i]);
const fitted = fitTapeModel([{ points: BED_POINTS, rise, added: first.strips }])!;

describe('planStrips', () => {
	it('predicts a clearly flatter bed with strips that stay on it', () => {
		expect(first.strips.length).toBeGreaterThan(0);
		expect(first.after.rms).toBeLessThan(0.7 * first.before.rms);
		for (const strip of first.strips) {
			expect(strip.x0).toBeGreaterThanOrEqual(0);
			expect(strip.y0).toBeGreaterThanOrEqual(0);
			expect(strip.x1).toBeLessThanOrEqual(315 + 1e-9);
			expect(strip.y1).toBeLessThanOrEqual(310 + 1e-9);
			expect(strip.x1).toBeGreaterThan(strip.x0);
			expect(strip.y1).toBeGreaterThan(strip.y0);
		}
	});

	it('never covers a 10 mm cell with more than maxLayers strips', () => {
		for (let y = 5; y < 310; y += 10)
			for (let x = 5; x < 315; x += 10) {
				const layers = first.strips.filter((s) => x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1);
				expect(layers.length).toBeLessThanOrEqual(OPTIONS.maxLayers);
			}
	});

	it('uses less tape than a free-tape plan and stays nearly as flat', () => {
		const bowl = BED_POINTS.map(
			([x, y]) => 0.15 * (((x - 157) / 157) ** 2 + ((y - 155) / 155) ** 2)
		);
		const priced = planStrips(BED_POINTS, bowl, [], OPTIONS);
		const free = planStrips(BED_POINTS, bowl, [], { ...OPTIONS, tapeCost: 0 });
		const tape = (strips: readonly Rect[]) =>
			strips.reduce((sum, s) => sum + (s.x1 - s.x0) * (s.y1 - s.y0), 0);
		expect(tape(priced.strips)).toBeLessThan(0.95 * tape(free.strips));
		expect(priced.after.rms).toBeLessThan(free.after.rms + OPTIONS.noise);
	});

	it('plans fewer pieces for a price per piece', () => {
		const bowl = BED_POINTS.map(
			([x, y]) => 0.15 * (((x - 157) / 157) ** 2 + ((y - 155) / 155) ** 2)
		);
		const balanced = planStrips(BED_POINTS, bowl, [], OPTIONS);
		const fewest = planStrips(BED_POINTS, bowl, [], { ...OPTIONS, pieceCost: 5 });
		expect(fewest.strips.length).toBeLessThan(0.8 * balanced.strips.length);
		expect(fewest.after.rms).toBeLessThan(0.5 * fewest.before.rms);
	});

	it('cuts no strip lengthwise when that is not allowed', () => {
		const widths = (allowHalfWidth: boolean) =>
			new Set(
				planStrips(BED_POINTS, bare, [], { ...OPTIONS, allowHalfWidth }).strips.map(
					(s) => s.stripWidth
				)
			);
		expect(widths(true)).toContain(24);
		expect([...widths(false)]).toEqual([48]);
	});

	it('plans from points that do not form a grid', () => {
		// Only a hand-made session file can hold such points.
		const scattered = BED_POINTS.map(([x, y], i): Point => [x + (i % 7), y - (i % 5)]);
		const heights = scattered.map(([x, y]) => surfaceHeight(x, y));
		const plan = planStrips(scattered, heights, [], OPTIONS);
		expect(plan.after.rms).toBeLessThan(0.7 * plan.before.rms);
	});

	it('plans no more strips than the limit', () => {
		expect(first.strips.length).toBeGreaterThan(3);
		expect(planStrips(BED_POINTS, bare, [], { ...OPTIONS, maxStrips: 3 }).strips).toHaveLength(3);
	});

	it('lists the largest strips first', () => {
		const areas = first.strips.map((s) => (s.x1 - s.x0) * (s.y1 - s.y0));
		expect(areas).toEqual([...areas].sort((a, b) => b - a));
	});
});

describe('closed loop', () => {
	it('recovers the true height and bridging length from one round', () => {
		expect(Math.abs(fitted.height - TRUE_MODEL.height)).toBeLessThan(0.01);
		expect(Math.abs(fitted.bridgingLength - TRUE_MODEL.bridgingLength)).toBeLessThanOrEqual(7.5);
	});

	it('keeps improving the real bed when replanned with the fitted model', () => {
		const second = planStrips(BED_POINTS, afterFirst, first.strips, { ...OPTIONS, ...fitted });
		const afterSecond = stickOn(afterFirst, second.strips);
		expect(rms(afterFirst)).toBeLessThan(0.7 * rms(bare));
		expect(second.strips.length).toBeGreaterThan(0);
		expect(rms(afterSecond)).toBeLessThan(rms(afterFirst));
	});

	it('has nothing to fit without a round', () => {
		expect(fitTapeModel([])).toBeNull();
	});
});
