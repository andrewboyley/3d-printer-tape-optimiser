import { describe, expect, it } from 'vitest';
import { lineScanPoints, measurementGrid } from './sampling.ts';
import { DEFAULT_SETTINGS } from './settings.ts';

const reach = { x0: 10, x1: 225, y0: 10, y1: 225 };

describe('measurementGrid', () => {
	it('uses at least two points per axis, never NaN', () => {
		const grid = measurementGrid({ ...DEFAULT_SETTINGS, gridColumns: 1, gridRows: 1 }, reach);
		expect(grid.points).toHaveLength(4);
		expect(grid.points.flat().every(Number.isFinite)).toBe(true);
	});

	it('clips the requested area to the reach', () => {
		const request = { ...DEFAULT_SETTINGS, gridFromX: 50, gridToX: 999, gridToY: 100 };
		expect(measurementGrid(request, reach)).toMatchObject({ x0: 50, x1: 225, y0: 10, y1: 100 });
	});
});

describe('lineScanPoints', () => {
	it('crosses the short side of the strip every 5 mm, within reach', () => {
		const points = lineScanPoints({ x0: 0, x1: 200, y0: 0, y1: 48 }, reach);
		expect(new Set(points.map(([x]) => x))).toEqual(new Set([100]));
		expect(points[0][1]).toBe(10);
		expect(points[1][1]).toBe(15);
		expect(points.at(-1)![1]).toBe(115);
	});
});
