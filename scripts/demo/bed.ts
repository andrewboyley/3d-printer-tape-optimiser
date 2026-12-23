/** @module The warped bed of the demo, the screenshots and the figures: the same numbers everywhere. */
import { randomNoise, surfaceHeight } from '../../src/lib/domain/testing/synthetic-bed.ts';

/** Probe noise in mm. */
const NOISE = 0.003;

/** @returns A probe of the bare bed; its noise repeats from run to run, in probing order. */
export function createBed() {
	const noise = randomNoise(7);
	return (x: number, y: number): number => surfaceHeight(x, y) + NOISE * noise();
}
