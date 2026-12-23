/** @module The numbers the user knows strips by. A piece keeps its number for good. */
import type { Rect } from '../types.ts';

/** @returns Equal for identical rectangles, which are one stack of layers. */
export const rectKey = ({ x0, x1, y0, y1 }: Rect): string => [x0, x1, y0, y1].join();

/**
 * @param pieces - New strips in plan order.
 * @param after - The highest number already taken.
 * @returns The pieces numbered from there on, identical rectangles sharing a number.
 */
export function numberStrips<T extends Rect>(
	pieces: readonly T[],
	after: number
): (T & { number: number })[] {
	const numbers = new Map<string, number>();
	return pieces.map((piece) => {
		const key = rectKey(piece);
		const number = numbers.get(key) ?? after + numbers.size + 1;
		numbers.set(key, number);
		return { ...piece, number };
	});
}
