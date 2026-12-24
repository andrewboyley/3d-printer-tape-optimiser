/** Judges a plan by the noise-free surface on a 5 mm grid, not by the probed points. */
import { flatness, planeResidual, type PlaneFreedom } from '../../../src/lib/domain/plane.ts';
import { predictedRise } from '../../../src/lib/domain/tape-model.ts';
import type { Rect } from '../../../src/lib/domain/types.ts';
import { BEDS, normal, REGION } from './problem.ts';

const DENSE: [number, number][] = [];
for (let y = REGION.y0; y <= REGION.y1; y += 5)
	for (let x = REGION.x0; x <= REGION.x1; x += 5) DENSE.push([x, y]);

/**
 * RMS and peak to valley of the true surface with the strips where they really ended up, after
 * removing what the screws can: the offset, or also the tilt.
 */
export function judge(
	bed: string,
	strips: readonly Rect[],
	height: number,
	bridgingLength: number,
	freedom: PlaneFreedom = 'offset'
) {
	const heights = DENSE.map(
		([x, y]) => BEDS[bed](x, y) + predictedRise(strips, [x, y], { height, bridgingLength })
	);
	return flatness(planeResidual(DENSE, heights, freedom));
}

/** Each strip shifted by a normal error of 2.5 mm per axis. */
export const misplace = (strips: readonly Rect[], random: () => number): Rect[] =>
	strips.map((s) => {
		const dx = 2.5 * normal(random);
		const dy = 2.5 * normal(random);
		return { x0: s.x0 + dx, x1: s.x1 + dx, y0: s.y0 + dy, y1: s.y1 + dy };
	});
