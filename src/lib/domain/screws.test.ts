import { describe, expect, it } from 'vitest';
import { screwAdjustments, screwEntryErrors } from './screws.ts';

/** A surface rising 0.001 mm per mm to the right, so a screw's height is its x / 1000. */
const rising = (x: number) => 0.001 * x;
const at = (name: string, x: number) => ({ name, x, y: 0 });
const referenceOf = (list: ReturnType<typeof screwAdjustments>) =>
	list.filter((screw) => screw.reference).map((screw) => screw.name);

describe('screwAdjustments', () => {
	it('leaves alone the screw from which the others need the least turning', () => {
		// Heights 0, 0.1 and 0.2 mm: from the middle one 0.2 mm in all, from either end 0.3 mm.
		const result = screwAdjustments(
			[at('low', 0), at('mid', 100), at('high', 200)],
			rising,
			0.5,
			true
		);
		expect(referenceOf(result)).toEqual(['mid']);
		expect(result[0]).toMatchObject({ direction: 'clockwise', degrees: 72 });
		expect(result[1].degrees).toBe(0);
		expect(result[2]).toMatchObject({ direction: 'anticlockwise', degrees: 72 });
		expect(result[0].turns).toBeCloseTo(0.2, 12);
		expect(result[2].turns).toBeCloseTo(-0.2, 12);
	});

	it('chooses the same screw however the list is ordered, without a tie', () => {
		const list = [at('mid', 100), at('high', 200), at('low', 0)];
		expect(referenceOf(screwAdjustments(list, rising, 0.5, true))).toEqual(['mid']);
	});

	it('breaks a tie in total turning by the smallest worst turn', () => {
		// Heights 0, 0.12, 0.1, 0.2: 0.22 mm in all from either middle one; at worst 0.1 from "lower".
		const list = [at('low', 0), at('upper', 120), at('lower', 100), at('high', 200)];
		expect(referenceOf(screwAdjustments(list, rising, 0.5, true))).toEqual(['lower']);
	});

	it('takes the first listed of two screws that are equally good', () => {
		// Heights 0, 0.01, 0.05, 0.06: both middle screws need 0.1 mm in all and 0.05 at worst,
		// though rounding noise makes the sums differ.
		const list = [at('a', 0), at('b', 10), at('c', 50), at('d', 60)];
		expect(referenceOf(screwAdjustments(list, rising, 0.5, true))).toEqual(['b']);
		const swapped = [at('a', 0), at('c', 50), at('b', 10), at('d', 60)];
		expect(referenceOf(screwAdjustments(swapped, rising, 0.5, true))).toEqual(['c']);
	});

	it('chooses nothing with fewer than three screws', () => {
		expect(screwAdjustments([at('low', 0), at('high', 200)], rising, 0.5, true)).toEqual([]);
	});

	it.each([
		['the first', [0.3, 0.31, 0.5]],
		['the second', [0.1, 0.32, 0.33]],
		['the third', [0.6, 0.2, 0.55]]
	])('levels the screws when %s is left alone', (_, heights) => {
		const list = [at('a', 0), at('b', 1), at('c', 2)];
		const result = screwAdjustments(list, (x) => heights[x], 0.5, true);
		const levelled = result.map((screw, i) => heights[i] + screw.turns * 0.5);
		expect(levelled[1]).toBeCloseTo(levelled[0], 12);
		expect(levelled[2]).toBeCloseTo(levelled[0], 12);
	});

	it('turns the screws the other way when clockwise lowers the bed', () => {
		const list = [at('low', 0), at('mid', 100), at('high', 200)];
		expect(screwAdjustments(list, rising, 0.5, false)[0].direction).toBe('anticlockwise');
	});
});

describe('screwEntryErrors', () => {
	const bed = { bedWidth: 235, bedDepth: 235 };

	it('accepts a good row and explains a bad one', () => {
		expect(screwEntryErrors({ name: 'a', x: '1', y: '2' }, bed)).toEqual({});
		expect(screwEntryErrors({ name: ' ', x: 'abc', y: '999' }, bed)).toEqual({
			name: 'name required',
			x: 'X: not a number',
			y: 'Y: off the bed (0–235)'
		});
		expect(screwEntryErrors({ name: '<b>', x: '1', y: '2' }, bed).name).toBe('< is not allowed');
	});
});
