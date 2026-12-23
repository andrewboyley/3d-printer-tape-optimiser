/**
 * @module How a rectangle of tape under the build plate raises the surface: the plate is a beam on an
 * elastic (Winkler) foundation, so a step is low-pass filtered over the bridging length ℓ.
 */
import type { Point, Rect, TapeModel } from './types.ts';

/**
 * @param bridgingLength - Bridging length ℓ in mm.
 * @returns The decay rate β = 1 / (√2 ℓ) of the step response.
 */
export const decayRate = (bridgingLength: number): number => 1 / (Math.SQRT2 * bridgingLength);

/**
 * Unit step response `E(x) = 1 − ½·e^(−βx)·cos βx` for `x ≥ 0`, mirrored for `x < 0`.
 *
 * @param distance - Signed distance past the step edge in mm.
 * @param beta - Decay rate, see {@link decayRate}.
 * @returns The fraction of the full height reached.
 */
export function stepResponse(distance: number, beta: number): number {
	const t = beta * Math.abs(distance);
	const tail = 0.5 * Math.exp(-t) * Math.cos(t);
	return distance >= 0 ? 1 - tail : tail;
}

/**
 * Separable response of one unit-height rectangle of tape at a point.
 *
 * @param rect - Area covered by the tape.
 * @param x - Point to evaluate, X in mm.
 * @param y - Point to evaluate, Y in mm.
 * @param bridgingLength - Bridging length ℓ in mm.
 * @returns The rise as a fraction of the tape height.
 */
export function tapeResponse(rect: Rect, x: number, y: number, bridgingLength: number): number {
	const beta = decayRate(bridgingLength);
	return (
		(stepResponse(x - rect.x0, beta) - stepResponse(x - rect.x1, beta)) *
		(stepResponse(y - rect.y0, beta) - stepResponse(y - rect.y1, beta))
	);
}

/**
 * @param strips - Tape layers, stacked rises add up.
 * @param point - Where to evaluate.
 * @param model - Height of a layer and bridging length.
 * @returns The predicted rise in mm.
 */
export function predictedRise(strips: readonly Rect[], [x, y]: Point, model: TapeModel): number {
	return strips.reduce(
		(sum, strip) => sum + model.height * tapeResponse(strip, x, y, model.bridgingLength),
		0
	);
}
