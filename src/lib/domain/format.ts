/** @module Number formatting used in user-facing messages and rounding used for stored positions. */

/**
 * @param value - Any finite number.
 * @returns The value rounded to 0.1.
 * @example roundToTenth(12.3456) // 12.3
 */
export const roundToTenth = (value: number): number => Number(value.toFixed(1));

/**
 * @param value - A length in mm.
 * @returns At most one decimal, without a trailing zero.
 */
export const formatPosition = (value: number): string => (Math.round(value * 10) / 10).toString();

/**
 * @param value - A height in mm.
 * @returns Three decimals (micrometres).
 */
export const formatHeight = (value: number): string => value.toFixed(3);

/** @returns The time of day of epoch milliseconds, hours and minutes. */
export const clockTime = (at: number): string =>
	new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
