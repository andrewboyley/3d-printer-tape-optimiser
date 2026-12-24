import { describe, expect, it } from 'vitest';
import { greyPlanned, shownGroups } from './shown-strips.ts';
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
	const labels = (...asked: (string | null)[]) =>
		shownGroups(groups, 'placed', asked).all.map((group) => group.label);

	it('shows everything on the measured and the all-tape maps', () => {
		expect(shownGroups(groups, 'measured', [])).toBe(groups);
		expect(shownGroups(groups, 'planned', [])).toBe(groups);
	});

	it('shows placed strips and the next one on the placed-tape map', () => {
		expect(labels()).toEqual(['2', '✓1']);
	});

	it('also shows a hidden strip that is selected or pointed at', () => {
		expect(labels(groups.planned[2].key, null)).toEqual(['2', '4', '✓1']);
		expect(labels(null, groups.planned[1].key)).toEqual(['2', '3', '✓1']);
	});

	it('greys the planned strips of an outdated plan and leaves placed ones alone', () => {
		const { planned, placed, all } = greyPlanned(groups);
		expect(new Set(planned.map((group) => group.colour))).toEqual(new Set(['#888']));
		expect(placed).toEqual(groups.placed);
		expect(all.map((group) => group.key)).toEqual(groups.all.map((group) => group.key));
	});
});
