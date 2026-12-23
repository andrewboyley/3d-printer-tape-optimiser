/** Judges a plan by the noise-free surface on a 5 mm grid, not by the probed points. */
import { predictedRise } from '../../../src/lib/domain/tape-model.ts';
import type { Rect } from '../../../src/lib/domain/types.ts';
import { BEDS, normal, REGION } from './problem.ts';

const DENSE: [number, number][] = [];
for (let y = REGION.y0; y <= REGION.y1; y += 5)
	for (let x = REGION.x0; x <= REGION.x1; x += 5) DENSE.push([x, y]);

/** RMS and peak to valley of the true surface with the strips where they really ended up. */
export function judge(
	bed: string,
	strips: readonly Rect[],
	height: number,
	bridgingLength: number
) {
	let sum = 0;
	let squares = 0;
	let min = Infinity;
	let max = -Infinity;
	for (const [x, y] of DENSE) {
		const z = BEDS[bed](x, y) + predictedRise(strips, [x, y], { height, bridgingLength });
		sum += z;
		squares += z * z;
		min = Math.min(min, z);
		max = Math.max(max, z);
	}
	return { rms: Math.sqrt(squares / DENSE.length - (sum / DENSE.length) ** 2), pv: max - min };
}

/** Each strip shifted by a normal error of 2.5 mm per axis. */
export const misplace = (strips: readonly Rect[], random: () => number): Rect[] =>
	strips.map((s) => {
		const dx = 2.5 * normal(random);
		const dy = 2.5 * normal(random);
		return { x0: s.x0 + dx, x1: s.x1 + dx, y0: s.y0 + dy, y1: s.y1 + dy };
	});
