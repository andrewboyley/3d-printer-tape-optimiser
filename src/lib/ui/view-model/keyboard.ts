/** @module Which key presses step through the strips. */

const ARROWS: Record<string, 1 | -1 | undefined> = {
	ArrowRight: 1,
	ArrowDown: 1,
	ArrowLeft: -1,
	ArrowUp: -1
};

/** Elements that use the arrow keys themselves. */
const EDITABLE = 'input, select, textarea, [contenteditable]:not([contenteditable="false"])';

/** The parts of a key event that matter. */
export interface KeyPress {
	key: string;
	altKey: boolean;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	target: { closest?: (selectors: string) => unknown } | null;
}

/**
 * @param press - A key press anywhere on the page.
 * @returns The direction to step, or `undefined` if the key belongs to something else.
 */
export function stepDirection(press: KeyPress): 1 | -1 | undefined {
	const { altKey, ctrlKey, metaKey, shiftKey, target } = press;
	if (altKey || ctrlKey || metaKey || shiftKey || target?.closest?.(EDITABLE)) return undefined;
	return ARROWS[press.key];
}
