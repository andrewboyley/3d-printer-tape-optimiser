import { describe, expect, it } from 'vitest';
import { stripProfile, stripShare } from './strip-rise.ts';

describe('stripShare', () => {
	it('is far below full height in the middle of a narrow strip', () => {
		// 1 − e^−t cos t with t = 12 / (√2 · 30), the half width in decay lengths.
		expect(stripShare(0, 24, 30)).toBeCloseTo(0.2763, 4);
	});

	it('reaches full height where the half width is π/√2 bridging lengths', () => {
		expect(stripShare(0, Math.PI * Math.SQRT2 * 30, 30)).toBeCloseTo(1, 10);
	});

	it('is half at the edge of a very wide strip and nothing far away', () => {
		expect(stripShare(500, 1000, 30)).toBeCloseTo(0.5, 6);
		expect(stripShare(2000, 48, 30)).toBeCloseTo(0, 10);
	});
});

describe('stripProfile', () => {
	it('samples both sides symmetrically', () => {
		const profile = stripProfile(48, 30, 100, 5);
		expect(profile.map(([offset]) => offset)).toEqual([-100, -50, 0, 50, 100]);
		expect(profile[0][1]).toBeCloseTo(profile[4][1], 12);
		expect(profile[1][1]).toBeCloseTo(profile[3][1], 12);
	});
});
