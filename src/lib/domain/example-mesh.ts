/** @module A made-up mesh for trying the app without a printer. */
import type { BedGeometry } from './geometry.ts';

const SIZE = 11;
/** Distance of the outer points from the bed's edges in mm. */
const MARGIN = 10;

/** Height in mm at a fraction of the bed's width and depth: a tilt, a broad dip and a low left edge. */
const height = (u: number, v: number): number =>
	0.06 * u -
	0.04 * v -
	0.18 * Math.exp(-((u - 0.6) ** 2 + (v - 0.55) ** 2) / 0.08) -
	0.1 * Math.exp(-((u / 0.15) ** 2)) +
	0.003 * Math.sin(37 * u + 53 * v);

const STEPS = Array.from({ length: SIZE }, (_, i) => i / (SIZE - 1));
/** Front row first, as written into the text. */
const rows = (): string[][] => STEPS.map((v) => STEPS.map((u) => height(u, v).toFixed(6)));

/**
 * @param heights - A measurement, front row first.
 * @returns Whether it is the made-up mesh. Told by the heights: a printer's profile may also be
 * called "example".
 */
export function isExampleMesh(heights: readonly number[]): boolean {
	const made = rows().flat();
	return heights.length === made.length && made.every((z, i) => Number(z) === heights[i]);
}

/**
 * @param bed - Size and position of the bed the example should fit.
 * @returns The mesh as Klipper saves it in `printer.cfg`.
 */
export function exampleMeshText({
	bedWidth,
	bedDepth,
	originX,
	originY
}: Pick<BedGeometry, 'bedWidth' | 'bedDepth' | 'originX' | 'originY'>): string {
	return [
		'[bed_mesh example]',
		'points =',
		...rows().map((row) => `\t${row.join(', ')}`),
		`min_x = ${originX + MARGIN}`,
		`max_x = ${originX + bedWidth - MARGIN}`,
		`min_y = ${originY + MARGIN}`,
		`max_y = ${originY + bedDepth - MARGIN}`,
		`x_count = ${SIZE}`,
		`y_count = ${SIZE}`
	].join('\n');
}
