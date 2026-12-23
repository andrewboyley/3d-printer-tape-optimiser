/**
 * @module Least-squares planes: removing the part of a height map that homing, bed movement or the
 * levelling screws can absorb, and measuring how flat the rest is.
 */
import { dot, solveLinearSystem } from './linear-algebra.ts';
import type { Point } from './types.ts';

/** What may be subtracted from a height map: a constant only, or a constant plus tilt. */
export type PlaneFreedom = 'offset' | 'offset-and-tilt';

/** Flatness figures of a height map. */
export interface Flatness {
	rms: number;
	/** Peak to valley. */
	pv: number;
	min: number;
	max: number;
}

/** Tilt columns are expressed per 100 mm to keep them comparable with the constant column. */
export const TILT_UNIT = 100;
const DEPENDENT_COLUMN_NORM = 1e-9;

/**
 * @param points - Sample positions.
 * @returns The centroid.
 */
export function centroid(points: readonly Point[]): Point {
	const count = points.length;
	return [
		points.reduce((sum, point) => sum + point[0], 0) / count,
		points.reduce((sum, point) => sum + point[1], 0) / count
	];
}

/**
 * Orthonormal basis (Gram–Schmidt) of the planes allowed by `freedom`, sampled at `points`.
 *
 * @param points - Sample positions.
 * @param freedom - Which plane components to span.
 * @returns One vector per independent component.
 */
export function planeBasis(points: readonly Point[], freedom: PlaneFreedom): Float64Array[] {
	const columns = [new Float64Array(points.length).fill(1)];
	if (freedom === 'offset-and-tilt') {
		const [meanX, meanY] = centroid(points);
		columns.push(Float64Array.from(points, (point) => (point[0] - meanX) / TILT_UNIT));
		columns.push(Float64Array.from(points, (point) => (point[1] - meanY) / TILT_UNIT));
	}
	const basis: Float64Array[] = [];
	for (const column of columns) {
		const orthogonal = removeComponents(basis, column);
		const norm = Math.sqrt(dot(orthogonal, orthogonal));
		if (norm < DEPENDENT_COLUMN_NORM) continue;
		basis.push(orthogonal.map((value) => value / norm));
	}
	return basis;
}

/**
 * @param basis - Orthonormal vectors from {@link planeBasis}.
 * @param values - Heights at the same points.
 * @returns The residual: `values` with every basis component removed.
 */
export function removeComponents(
	basis: readonly Float64Array[],
	values: ArrayLike<number>
): Float64Array {
	const residual = Float64Array.from(values);
	for (const vector of basis) {
		const amount = dot(vector, residual);
		for (let i = 0; i < residual.length; i++) residual[i] -= amount * vector[i];
	}
	return residual;
}

/**
 * @param points - Sample positions.
 * @param heights - Height at each point.
 * @param freedom - Which plane components to remove.
 * @returns The non-flat part of the heights.
 */
export const planeResidual = (
	points: readonly Point[],
	heights: ArrayLike<number>,
	freedom: PlaneFreedom
): Float64Array => removeComponents(planeBasis(points, freedom), heights);

/**
 * @param values - Heights, normally a residual.
 * @returns RMS, peak to valley and extremes.
 */
export function flatness(values: ArrayLike<number>): Flatness {
	let sumOfSquares = 0;
	let min = Infinity;
	let max = -Infinity;
	for (let i = 0; i < values.length; i++) {
		const value = values[i];
		sumOfSquares += value * value;
		if (value < min) min = value;
		if (value > max) max = value;
	}
	return { rms: Math.sqrt(sumOfSquares / values.length), pv: max - min, min, max };
}

/**
 * Least-squares plane `z = c + a·x + b·y`.
 *
 * @param points - Sample positions.
 * @param heights - Height at each point.
 * @returns A function giving the plane height anywhere.
 */
export function fitPlane(
	points: readonly Point[],
	heights: ArrayLike<number>
): (x: number, y: number) => number {
	const normal = [
		[0, 0, 0],
		[0, 0, 0],
		[0, 0, 0]
	];
	const target = [0, 0, 0];
	points.forEach((point, i) => {
		const row = [1, point[0], point[1]];
		for (let j = 0; j < 3; j++) {
			target[j] += row[j] * heights[i];
			for (let k = 0; k < 3; k++) normal[j][k] += row[j] * row[k];
		}
	});
	const [offset, slopeX, slopeY] = solveLinearSystem(normal, target);
	return (x, y) => offset + slopeX * x + slopeY * y;
}
