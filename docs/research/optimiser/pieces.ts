/**
 * What a price per piece buys, and what not cutting the roll lengthwise costs. Plans every case with
 * the app's own planner and judges it on the noise-free bed, then plans the app's example mesh.
 * `node docs/research/optimiser/run.ts pieces [tape:piece ...]`
 */
import { exampleMeshText } from '../../../src/lib/domain/example-mesh.ts';
import { parseMeshText } from '../../../src/lib/domain/mesh-text.ts';
import { planStrips, type PlanOptions } from '../../../src/lib/domain/planner.ts';
import { latticeGrid } from '../../../src/lib/domain/sampling.ts';
import { DEFAULT_SETTINGS } from '../../../src/lib/domain/settings.ts';
import type { Rect } from '../../../src/lib/domain/types.ts';
import { judge } from './judge.ts';
import { area, CASES, cpuMs, loadCase, OPTIONS } from './problem.ts';

const asked = process.argv.slice(3).map((pair) => pair.split(':').map(Number));
const PRICES = asked.length
	? asked
	: [
			...[0, 10, 30, 100].map((tape) => [tape, 0]),
			...[0, 10].flatMap((tape) => [2, 3, 5, 7, 10, 15, 20, 40].map((piece) => [tape, piece]))
		];

const metres = (strips: readonly Rect[]) =>
	strips.reduce((t, s) => t + area(s), 0) / OPTIONS.rollWidth / 1000;

const mesh = parseMeshText(exampleMeshText(DEFAULT_SETTINGS));
const [[x0, y0], [x1, y1]] = [mesh.meshMin!, mesh.meshMax!];
const example = latticeGrid({ x0, x1, y0, y1 }, mesh.matrix[0].length, mesh.matrix.length);

console.log('tilt | cuts | tape:piece | pieces | metres | RMS mm | P-P mm | s, mean | s, worst');
console.log('  then the example mesh: pieces, metres, predicted RMS and P-P mm');
for (const freedom of ['offset-and-tilt', 'offset'] as const)
	for (const allowHalfWidth of [true, false])
		for (const [tapeCost, pieceCost] of PRICES) {
			const options: PlanOptions = { ...OPTIONS, freedom, tapeCost, pieceCost, allowHalfWidth };
			const sum = { pieces: 0, metres: 0, rms: 0, pv: 0, seconds: 0 };
			let worst = 0;
			for (const id of CASES) {
				const { bed, grid, heights } = loadCase(id);
				const start = cpuMs();
				const { strips } = planStrips(grid.points, heights, [], options);
				const seconds = (cpuMs() - start) / 1000;
				const { rms, pv } = judge(bed, strips, OPTIONS.height, OPTIONS.bridgingLength, freedom);
				sum.pieces += strips.length;
				sum.metres += metres(strips);
				sum.rms += rms;
				sum.pv += pv;
				sum.seconds += seconds;
				worst = Math.max(worst, seconds);
			}
			const own = planStrips(example.points, mesh.matrix.flat(), [], {
				...options,
				region: example
			});
			const mean = (value: number, digits: number) => (value / CASES.length).toFixed(digits);
			console.log(
				[
					freedom === 'offset' ? 'off' : 'on',
					allowHalfWidth ? 'on' : 'off',
					`${tapeCost}:${pieceCost}`,
					mean(sum.pieces, 1),
					mean(sum.metres, 2),
					mean(sum.rms, 4),
					mean(sum.pv, 3),
					mean(sum.seconds, 2),
					worst.toFixed(2),
					`example ${own.strips.length}, ${metres(own.strips).toFixed(2)}, ${own.after.rms.toFixed(4)}, ${own.after.pv.toFixed(3)}`
				].join(' | ')
			);
		}
