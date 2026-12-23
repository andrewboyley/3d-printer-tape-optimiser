/** @module The help page's plot: the plate's rise across a very long strip of tape. */
import { decayRate, stepResponse } from '../../domain/tape-model.ts';

/**
 * @param offset - Distance from the middle of the strip in mm.
 * @param width - Strip width in mm.
 * @param bridgingLength - Bridging length ℓ in mm.
 * @returns The rise as a fraction of the tape height.
 */
export function stripShare(offset: number, width: number, bridgingLength: number): number {
	const beta = decayRate(bridgingLength);
	return stepResponse(offset + width / 2, beta) - stepResponse(offset - width / 2, beta);
}

/**
 * @param width - Strip width in mm.
 * @param bridgingLength - Bridging length ℓ in mm.
 * @param halfSpan - Distance sampled on each side of the middle.
 * @param count - Number of samples, at least 2.
 * @returns `[offset, share]` pairs from left to right.
 */
export const stripProfile = (
	width: number,
	bridgingLength: number,
	halfSpan: number,
	count: number
): [number, number][] =>
	Array.from({ length: count }, (_, i) => {
		const offset = -halfSpan + (2 * halfSpan * i) / (count - 1);
		return [offset, stripShare(offset, width, bridgingLength)];
	});
