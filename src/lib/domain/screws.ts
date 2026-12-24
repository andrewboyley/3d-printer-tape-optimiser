/** @module Levelling screws: their positions, thread pitches and how far to turn each one. */

/** A levelling screw in bed mm. */
export interface Screw {
	name: string;
	x: number;
	y: number;
	/** Read from `screws_tilt_adjust`, so it may be a few mm short of the real screw. */
	probed?: boolean;
}

/** Millimetres of travel per turn of the usual screw threads. */
export const THREAD_PITCHES: Readonly<Record<string, number>> = {
	M3: 0.5,
	M4: 0.7,
	M5: 0.8,
	M6: 1.0
};

/** Fewer screws than this do not fix a plane, so there is no tilt to turn out. */
export const MIN_SCREWS_FOR_TILT = 3;

/** How one screw has to be turned. */
export interface ScrewAdjustment {
	name: string;
	/** Bed movement wanted at the screw; positive raises. */
	rise: number;
	/** Signed turns, positive raises. */
	turns: number;
	direction: 'clockwise' | 'anticlockwise';
	/** Size of the turn. */
	degrees: number;
	/** The one screw to leave alone; the others are turned to it. */
	reference: boolean;
}

/**
 * @param screws - Screws.
 * @param surfaceHeight - Fitted plane of the bed.
 * @param pitch - Millimetres per turn.
 * @param clockwiseRaises - Whether turning clockwise (from above) raises the bed.
 * @returns One adjustment per screw, the reference screw's being zero; none with fewer than
 * {@link MIN_SCREWS_FOR_TILT}.
 */
export function screwAdjustments(
	screws: readonly Screw[],
	surfaceHeight: (x: number, y: number) => number,
	pitch: number,
	clockwiseRaises: boolean
): ScrewAdjustment[] {
	if (screws.length < MIN_SCREWS_FOR_TILT) return [];
	const heights = screws.map(({ x, y }) => surfaceHeight(x, y));
	const chosen = referenceIndex(heights);
	return screws.map(({ name }, i) => {
		const rise = heights[chosen] - heights[i];
		const turns = rise / pitch;
		return {
			name,
			rise,
			turns,
			direction: rise > 0 === clockwiseRaises ? 'clockwise' : 'anticlockwise',
			degrees: Math.round(Math.abs(turns) * 360),
			reference: i === chosen
		};
	});
}

/** Heights closer than this, in mm, are the same: rounding noise, far below what a screw can do. */
const TIE = 1e-9;
const compare = (a: number, b: number) => (Math.abs(a - b) < TIE ? 0 : a - b);

/** The screw from which the others need the least turning: in total, then at worst, then listed first. */
function referenceIndex(heights: readonly number[]): number {
	const costs = heights.map((from, index) => {
		const moves = heights.map((h) => Math.abs(h - from));
		return { index, total: moves.reduce((a, b) => a + b, 0), worst: Math.max(...moves) };
	});
	return costs.sort((a, b) => compare(a.total, b.total) || compare(a.worst, b.worst))[0].index;
}

/**
 * @param name - A screw name.
 * @returns Why the name cannot be used, or `null`. `<` is refused because names reach markup.
 */
export function screwNameError(name: string): string | null {
	if (!name.trim()) return 'name required';
	return name.includes('<') ? '< is not allowed' : null;
}

/**
 * Checks a screw as typed, before it is turned into numbers.
 *
 * @param entry - Raw field texts.
 * @param bed - Bed size.
 * @returns A message per faulty field; empty when everything is fine.
 */
export function screwEntryErrors(
	entry: { name: string; x: string; y: string },
	bed: { bedWidth: number; bedDepth: number }
): Partial<Record<'name' | 'x' | 'y', string>> {
	const errors: Partial<Record<'name' | 'x' | 'y', string>> = {};
	const nameError = screwNameError(entry.name);
	if (nameError) errors.name = nameError;
	for (const [field, limit] of [
		['x', bed.bedWidth],
		['y', bed.bedDepth]
	] as const) {
		const label = field.toUpperCase();
		if (!isNumberText(entry[field])) errors[field] = `${label}: not a number`;
		else if (Number(entry[field]) < 0 || Number(entry[field]) > limit)
			errors[field] = `${label}: off the bed (0–${limit})`;
	}
	return errors;
}

/**
 * @param text - A field value.
 * @returns Whether it is a finite number.
 */
export const isNumberText = (text: string): boolean =>
	text.trim() !== '' && Number.isFinite(Number(text));
