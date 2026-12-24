import { describe, expect, it } from 'vitest';
import type { MapMode } from './height-map.ts';
import { greyPlanned, nextKey, shownGroups } from './shown-strips.ts';
import { groupStrips } from './strips.ts';

const piece = (number: number) => ({
	id: number,
	number,
	x0: number * 50,
	x1: number * 50 + 40,
	y0: 0,
	y1: 100,
	stripWidth: 48
});

describe('the strips each view shows', () => {
	const groups = groupStrips([{ ...piece(1), pending: true }], [2, 3, 4].map(piece));
	const labels = (mode: MapMode, ...asked: (string | null)[]) =>
		shownGroups(groups, mode, asked).all.map((group) => group.label);

	it('shows no tape on the measured map, not even a selected or pointed strip', () => {
		const shown = shownGroups(groups, 'measured', [groups.planned[0].key, groups.placed[0].key]);
		expect(shown).toEqual({ planned: [], placed: [], all: [] });
	});

	it('shows placed and planned strips in the tape view', () => {
		expect(labels('planned')).toEqual(['2', '3', '4', '✓1']);
	});

	it('shows only placed strips when asked to, not even the next one', () => {
		expect(labels('placed')).toEqual(['✓1']);
	});

	it('still shows a planned strip that is selected or pointed at', () => {
		expect(labels('placed', groups.planned[2].key, null)).toEqual(['4', '✓1']);
		expect(labels('placed', null, groups.planned[1].key)).toEqual(['3', '✓1']);
	});

	it('makes the next strip stand out where the plan is shown', () => {
		expect(nextKey(groups, 'planned')).toBe(groups.planned[0].key);
		expect(nextKey(groups, 'placed')).toBeNull();
		expect(nextKey(groups, 'measured')).toBeNull();
		expect(nextKey(groupStrips([], []), 'planned')).toBeNull();
	});

	it('greys the planned strips of an outdated plan and leaves placed ones alone', () => {
		const { planned, placed, all } = greyPlanned(groups);
		expect(new Set(planned.map((group) => group.colour))).toEqual(new Set(['#888']));
		expect(placed).toEqual(groups.placed);
		expect(all.map((group) => group.key)).toEqual(groups.all.map((group) => group.key));
	});
});
