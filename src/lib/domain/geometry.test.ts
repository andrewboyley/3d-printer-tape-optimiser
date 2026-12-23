import { describe, expect, it } from 'vitest';
import { OutOfReachError } from './errors.ts';
import { correctedOrigin, nozzlePositionFor, probeReach, screwBedPosition } from './geometry.ts';

const geometry = {
	bedWidth: 235,
	bedDepth: 235,
	originX: -5,
	originY: 0,
	probeOffsetX: -40,
	probeOffsetY: -10
};
const limits = { min: [-10, -5, 0], max: [235, 235, 250] };

describe('frames', () => {
	it('shifts the travel limits by the probe offset and keeps 3 mm off the edges', () => {
		expect(probeReach(geometry, limits)).toEqual({ x0: 3, x1: 199.5, y0: 3, y1: 224.5 });
	});

	it('gives the nozzle position that puts the probe over a bed point', () => {
		expect(nozzlePositionFor(geometry, limits, [100, 100])).toEqual([135, 110]);
		expect(() => nozzlePositionFor(geometry, limits, [220, 100])).toThrow(OutOfReachError);
	});

	it('adds the probe offset to screws_tilt_adjust positions only', () => {
		expect(screwBedPosition(geometry, 'screws_tilt_adjust', [70, 40])).toEqual([35, 30]);
		expect(screwBedPosition(geometry, 'bed_screws', [30, 30])).toEqual([35, 30]);
	});

	it('corrects the edge positions from the ruler check', () => {
		expect(correctedOrigin(geometry, 62, 59)).toEqual({ originX: -7, originY: 1 });
	});
});
