import { describe, expect, it } from 'vitest';
import { fitTapeModel, type FitPrior } from './fit.ts';
import { BED_POINTS, randomNoise, tapedHeights, TRUE_MODEL } from './testing/synthetic-bed.ts';

const added = [{ x0: 40, x1: 240, y0: 120, y1: 168 }];
const bare = tapedHeights(BED_POINTS, []);
const rise = tapedHeights(BED_POINTS, added).map((z, i) => z - bare[i]);
const prior: FitPrior = { height: 0.05, bridgingLength: 30, heightSpread: 0.25, lengthSpread: 0.3 };
const fit = (rises: number[], pull?: FitPrior) =>
	fitTapeModel([{ points: BED_POINTS, rise: rises, added }], undefined, pull)!;

describe('fitTapeModel with a prior', () => {
	it('lets exact measurements decide alone', () => {
		const { height, bridgingLength } = fit(rise, prior);
		expect(height).toBeCloseTo(TRUE_MODEL.height, 4);
		expect(bridgingLength).toBe(TRUE_MODEL.bridgingLength);
	});

	it('pulls towards the prior as far as noise leaves room', () => {
		const random = randomNoise();
		const noisy = rise.map((z) => z + 0.05 * random());
		const free = fit(noisy);
		const pulled = fit(noisy, prior);
		expect(Math.abs(pulled.height - prior.height)).toBeLessThan(
			Math.abs(free.height - prior.height)
		);
		expect(pulled.rms).toBeGreaterThanOrEqual(free.rms);
	});
});
