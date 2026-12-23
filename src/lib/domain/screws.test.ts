import { describe, expect, it } from 'vitest';
import { screwAdjustments, screwEntryErrors } from './screws.ts';

const screws = [
	{ name: 'ref', x: 0, y: 0 },
	{ name: 'right', x: 200, y: 0 }
];
const slope = (x: number) => 0.001 * x;

describe('screwAdjustments', () => {
	it('turns every screw to the height of the reference screw', () => {
		const [reference, right] = screwAdjustments(screws, slope, 0.5, true);
		expect(reference.turns).toBeCloseTo(0, 12);
		expect(right).toMatchObject({ direction: 'anticlockwise', degrees: 144 });
		expect(right.turns).toBeCloseTo(-0.4, 12);
	});

	it('reverses the direction when clockwise lowers the bed', () => {
		expect(screwAdjustments(screws, slope, 0.5, false)[1].direction).toBe('clockwise');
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
