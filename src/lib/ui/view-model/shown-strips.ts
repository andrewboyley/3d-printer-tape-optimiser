/** @module Which strips the bed shows in each view. */
import type { MapMode } from './height-map.ts';
import type { StripGroups } from './strips.ts';

const OUTDATED_COLOUR = '#707070';

/**
 * @param groups - All strips.
 * @returns The planned ones greyed, to tell an outdated plan from the one to come.
 */
export function greyPlanned({ planned, placed, all }: StripGroups): StripGroups {
	const grey = planned.map((group) => ({ ...group, colour: OUTDATED_COLOUR }));
	return { planned: grey, placed, all: [...grey, ...all.filter((group) => group.placed)] };
}

/**
 * The measured map shows no tape. With only the placed tape asked for, planned strips are left out,
 * except those the user has selected or is pointing at.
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
	if (mode === 'planned') return groups;
	if (mode === 'measured') return { planned: [], placed: [], all: [] };
	const planned = groups.planned.filter((group) => asked.includes(group.key));
	return {
		planned,
		placed: groups.placed,
		all: [...planned, ...groups.all.filter((group) => group.placed)]
	};
}

/**
 * @param groups - All strips.
 * @param mode - Chosen view.
 * @returns The strip to mark as next: the first to stick on, where the plan is shown.
 */
export const nextKey = ({ planned }: StripGroups, mode: MapMode): string | null =>
	mode === 'planned' ? (planned[0]?.key ?? null) : null;
