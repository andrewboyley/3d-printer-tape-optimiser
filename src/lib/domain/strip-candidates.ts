/** @module The dictionary of strips that can actually be cut and placed. */
import type { Rect, Strip } from './types.ts';

/** What limits the strips that are considered. */
export interface StripDictionaryOptions {
	rollWidth: number;
	bedWidth: number;
	bedDepth: number;
	/** Length and position increment. */
	step: number;
	/** Measured area; strips further than one bridging length from it are ignored. */
	region: Rect;
	bridgingLength: number;
	/** Whether the roll may be cut lengthwise into half-width strips. */
	allowHalfWidth: boolean;
}

const MIN_STRIP_LENGTH = 20;
const FIT_TOLERANCE = 1e-9;
const SAME_POSITION_TOLERANCE = 1e-6;

/**
 * Start positions of a segment of `length` on an axis of `axisLength`: every `step`, plus flush with
 * the far end.
 *
 * @param length - Segment length.
 * @param axisLength - Axis length.
 * @param step - Position increment.
 * @returns Ascending start positions.
 */
export function startPositions(length: number, axisLength: number, step: number): number[] {
	const starts: number[] = [];
	for (let start = 0; start + length <= axisLength + FIT_TOLERANCE; start += step)
		starts.push(start);
	const flush = axisLength - length;
	const last = starts.at(-1);
	if (flush >= 0 && (last === undefined || Math.abs(flush - last) > SAME_POSITION_TOLERANCE))
		starts.push(flush);
	return starts;
}

/**
 * Every full-width and, if allowed, half-width strip, in both orientations, that fits on the bed near the region.
 * The order is significant: the planner breaks ties by it.
 *
 * @param options - Roll, bed, step and measured region.
 * @returns The candidate strips.
 */
export function buildStripCandidates(options: StripDictionaryOptions): Required<Strip>[] {
	const { rollWidth, bedWidth, bedDepth, step } = options;
	const longest = Math.max(bedWidth, bedDepth);
	const candidates: Required<Strip>[] = [];
	const widths = options.allowHalfWidth ? [rollWidth, rollWidth / 2] : [rollWidth];
	for (const width of widths) {
		const shortest = Math.ceil(Math.max(width, MIN_STRIP_LENGTH) / step) * step;
		for (let length = shortest; length <= longest; length += step) {
			addPlacements(candidates, options, width, length, width);
			// A square strip is the same in both orientations.
			if (length !== width) addPlacements(candidates, options, width, width, length);
		}
	}
	return candidates;
}

function addPlacements(
	candidates: Required<Strip>[],
	{ bedWidth, bedDepth, step, region, bridgingLength }: StripDictionaryOptions,
	stripWidth: number,
	sizeX: number,
	sizeY: number
): void {
	if (sizeX > bedWidth || sizeY > bedDepth) return;
	for (const x0 of startPositions(sizeX, bedWidth, step)) {
		if (x0 + sizeX < region.x0 - bridgingLength || x0 > region.x1 + bridgingLength) continue;
		for (const y0 of startPositions(sizeY, bedDepth, step)) {
			if (y0 + sizeY < region.y0 - bridgingLength || y0 > region.y1 + bridgingLength) continue;
			candidates.push({ x0, y0, x1: x0 + sizeX, y1: y0 + sizeY, stripWidth });
		}
	}
}
