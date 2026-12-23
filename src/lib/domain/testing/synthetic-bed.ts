/** @module Deterministic bed used by tests: tilt, a drooping left edge, one dip and probe noise. */
import { latticeGrid } from '../sampling.ts';
import { predictedRise } from '../tape-model.ts';
import type { Point, Rect, TapeModel } from '../types.ts';

/** What the tape "really" does in the tests. */
export const TRUE_MODEL: TapeModel = { height: 0.07, bridgingLength: 35 };

/**
 * @param x - Bed X.
 * @param y - Bed Y.
 * @returns Noise-free surface height.
 */
export const surfaceHeight = (x: number, y: number): number =>
	0.0004 * x -
	0.0003 * y -
	0.2 * Math.exp(-(((x - 5) / 30) ** 2)) -
	0.08 * Math.exp(-(((x - 150) ** 2 + (y - 200) ** 2) / 1600));

/**
 * @param seed - Start of the sequence.
 * @returns A reproducible generator of values in (-1, 1).
 */
export const randomNoise =
	(seed = 1) =>
	(): number =>
		((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;

/** The 12 × 12 measurement points of the synthetic bed. */
export const BED_POINTS: Point[] = latticeGrid({ x0: 10, x1: 265, y0: 10, y1: 300 }, 12, 12).points;

/**
 * @param points - Sample positions.
 * @param tape - Strips stuck on the bed.
 * @returns The surface as the true tape model would leave it.
 */
export const tapedHeights = (points: readonly Point[], tape: readonly Rect[]): number[] =>
	points.map(([x, y]) => surfaceHeight(x, y) + predictedRise(tape, [x, y], TRUE_MODEL));
