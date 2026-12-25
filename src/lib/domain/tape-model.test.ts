import { describe, expect, it } from 'vitest';
import { predictedRise, stepResponse, tapeResponse } from './tape-model.ts';

const BETA = 0.03;

describe('stepResponse', () => {
	it('is one half on the edge, point-symmetric and reaches full height far away', () => {
		expect(Math.abs(stepResponse(0, BETA) - 0.5)).toBeLessThan(1e-12);
		expect(Math.abs(stepResponse(-20, BETA) + stepResponse(20, BETA) - 1)).toBeLessThan(1e-12);
		expect(Math.abs(stepResponse(1e4, BETA) - 1)).toBeLessThan(1e-9);
	});

	it.each([5, 40])('has the beam-on-foundation Green function as derivative at %i', (x) => {
		const numeric = (stepResponse(x + 1e-4, BETA) - stepResponse(x - 1e-4, BETA)) / 2e-4;
		const green = (BETA / 2) * Math.exp(-BETA * x) * (Math.cos(BETA * x) + Math.sin(BETA * x));
		expect(Math.abs(numeric - green)).toBeLessThan(1e-6);
	});
});

describe('tapeResponse', () => {
	it('reaches about full height in the middle of a wide piece, overshooting slightly', () => {
		const middle = tapeResponse({ x0: 0, x1: 300, y0: 0, y1: 300 }, 150, 150, 30);
		expect(middle).toBeGreaterThan(0.97);
		expect(middle).toBeLessThan(1.08);
		const huge = tapeResponse({ x0: 0, x1: 3000, y0: 0, y1: 3000 }, 1500, 1500, 30);
		expect(Math.abs(huge - 1)).toBeLessThan(1e-9);
	});

	it('stays well below full height on a narrow piece (bridging)', () => {
		expect(tapeResponse({ x0: 140, x1: 160, y0: 140, y1: 160 }, 150, 150, 30)).toBeLessThan(0.5);
	});

	it('adds up stacked layers', () => {
		const strip = { x0: 0, x1: 100, y0: 0, y1: 100 };
		const model = { height: 0.05, bridgingLength: 30 };
		// Worked by hand: 0.05 × (1 − e^−t cos t)², t = 50 / (√2 · 30).
		const one = predictedRise([strip], [50, 50], model);
		expect(one).toBeCloseTo(0.0389, 4);
		expect(predictedRise([strip, strip], [50, 50], model)).toBeCloseTo(2 * one, 12);
	});
});
