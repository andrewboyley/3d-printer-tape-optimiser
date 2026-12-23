import { describe, expect, it } from 'vitest';
import { fitPlane, flatness, planeResidual } from './plane.ts';
import { BED_POINTS } from './testing/synthetic-bed.ts';

const tilted = BED_POINTS.map(([x, y]) => 0.1 + 0.001 * x - 0.002 * y);

describe('planes', () => {
	it('leaves no residual on a pure plane when tilt is allowed', () => {
		const residual = planeResidual(BED_POINTS, tilted, 'offset-and-tilt');
		expect(flatness(residual).rms).toBeLessThan(1e-12);
		expect(flatness(planeResidual(BED_POINTS, tilted, 'offset')).rms).toBeGreaterThan(0.1);
	});

	it('evaluates the least-squares plane anywhere', () => {
		expect(Math.abs(fitPlane(BED_POINTS, tilted)(100, 50) - 0.1)).toBeLessThan(1e-9);
	});
});
