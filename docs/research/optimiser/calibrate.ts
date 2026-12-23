/**
 * Single-line calibration of h and ℓ: the app's grid search against the same with a prior.
 * `node .../run.ts calibrate`. Prior: h ~ N(0.05, 0.015), ln(ℓ / 30) ~ N(0, 0.3).
 */
import assert from 'node:assert';
import { fitTapeModel } from '../../../src/lib/domain/fit.ts';
import { dot } from '../../../src/lib/domain/linear-algebra.ts';
import { planeBasis, removeComponents } from '../../../src/lib/domain/plane.ts';
import { planStrips } from '../../../src/lib/domain/planner.ts';
import { lineScanPoints } from '../../../src/lib/domain/sampling.ts';
import { predictedRise, tapeResponse } from '../../../src/lib/domain/tape-model.ts';
import type { Point, Rect, TapeModel } from '../../../src/lib/domain/types.ts';
import { area, BEDS, loadCase, normal, OPTIONS, REGION, rng } from './problem.ts';
import { misplace } from './judge.ts';

const H = 0.05;
const L = 30;

/** MAP estimate on the same ℓ grid as the app; `sigma` is the noise of one rise sample. */
function withPrior(points: Point[], rise: number[], strip: Rect, sigma: number): TapeModel {
	const basis = planeBasis(points, 'offset-and-tilt');
	const y = removeComponents(basis, rise);
	let best = { error: Infinity, height: H, bridgingLength: L };
	for (let length = 5; length <= 100; length += 2.5) {
		const a = removeComponents(
			basis,
			points.map(([px, py]) => tapeResponse(strip, px, py, length))
		);
		const height =
			(dot(a, y) / sigma ** 2 + H / 0.015 ** 2) / (dot(a, a) / sigma ** 2 + 1 / 0.015 ** 2);
		let error = ((height - H) / 0.015) ** 2 + (Math.log(length / L) / 0.3) ** 2;
		for (let i = 0; i < y.length; i++) error += ((y[i] - height * a[i]) / sigma) ** 2;
		if (error < best.error) best = { error, height, bridgingLength: length };
	}
	return best;
}

const quantile = (values: number[], q: number) =>
	[...values].sort((a, b) => a - b)[Math.floor(q * (values.length - 1))];

for (const noise of [0.003, 0.01])
	for (const spread of [0.2, 0.5]) {
		const errors: Record<string, { h: number[]; l: number[] }> = {};
		let rejected = 0;
		for (const bed of Object.keys(BEDS)) {
			const data = loadCase(`${bed}-12-1`);
			const first = planStrips(data.grid.points, data.heights, [], OPTIONS).strips.reduce((a, b) =>
				area(a) >= area(b) ? a : b
			);
			const points = lineScanPoints(first, REGION);
			const random = rng(bed.length * 131 + Math.round(noise * 1e4) + spread * 10);
			for (let trial = 0; trial < 50; trial++) {
				const truth = {
					height: H * (1 + spread * (2 * random() - 1)),
					bridgingLength: L * (1 + spread * (2 * random() - 1))
				};
				const [actual] = misplace([first], random);
				const rise = points.map(
					(p) => predictedRise([actual], p, truth) + 0.01 + noise * Math.SQRT2 * normal(random)
				);
				const plain = fitTapeModel([{ points, rise, added: [first] }])!;
				const map = withPrior(points, rise, first, noise * Math.SQRT2);
				const accepted = plain.height > 0.005 && plain.height < 1;
				if (!accepted) rejected++;
				for (const [name, model] of Object.entries({
					none: { height: H, bridgingLength: L },
					app: accepted ? plain : { height: H, bridgingLength: L },
					prior: map
				})) {
					const e = (errors[name] ??= { h: [], l: [] });
					e.h.push(Math.abs(model.height / truth.height - 1));
					e.l.push(Math.abs(model.bridgingLength / truth.bridgingLength - 1));
				}
			}
		}
		assert(Object.keys(errors).length === 3);
		for (const [method, e] of Object.entries(errors))
			console.log(
				JSON.stringify({
					noise,
					spread,
					method,
					trials: e.h.length,
					rejected: method === 'app' ? rejected : 0,
					hMedian: quantile(e.h, 0.5),
					h90: quantile(e.h, 0.9),
					lMedian: quantile(e.l, 0.5),
					l90: quantile(e.l, 0.9)
				})
			);
	}
