/** @module Which strips the bed shows in each view. */
import type { MapMode } from './height-map.ts';
import type { StripGroups } from './strips.ts';

/**
 * The view of the placed tape leaves out the planned strips, except the next one and those the user
 * has selected or is pointing at.
 *
 * @param groups - All strips.
 * @param mode - Chosen view.
 * @param asked - Keys of the selected and the highlighted strip.
 * @returns The strips the bed shows.
 */
export function shownGroups(
	groups: StripGroups,
	mode: MapMode,
	asked: readonly (string | null | undefined)[]
): StripGroups {
	if (mode !== 'placed') return groups;
	const planned = groups.planned.filter((group, i) => !i || asked.includes(group.key));
	return {
		planned,
		placed: groups.placed,
		all: [...planned, ...groups.all.filter((group) => group.placed)]
	};
}
