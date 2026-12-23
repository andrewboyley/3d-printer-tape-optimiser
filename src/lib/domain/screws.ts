/** @module Levelling screws: their positions, thread pitches and how far to turn each one. */

/** A levelling screw in bed mm. The first screw of a list is the reference and is never turned. */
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
}

/**
 * @param screws - Screws, reference first.
 * @param surfaceHeight - Fitted plane of the bed.
 * @param pitch - Millimetres per turn.
 * @param clockwiseRaises - Whether turning clockwise (from above) raises the bed.
 * @returns One adjustment per screw, the reference screw's being zero.
 */
export function screwAdjustments(
	screws: readonly Screw[],
	surfaceHeight: (x: number, y: number) => number,
	pitch: number,
	clockwiseRaises: boolean
): ScrewAdjustment[] {
	if (!screws.length) return [];
	const reference = surfaceHeight(screws[0].x, screws[0].y);
	return screws.map(({ name, x, y }) => {
		const rise = -(surfaceHeight(x, y) - reference);
		const turns = rise / pitch;
		return {
			name,
			rise,
			turns,
			direction: rise > 0 === clockwiseRaises ? 'clockwise' : 'anticlockwise',
			degrees: Math.round(Math.abs(turns) * 360)
		};
	});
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
