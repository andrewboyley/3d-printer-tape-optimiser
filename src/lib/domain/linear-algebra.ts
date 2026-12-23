/** @module Small dense linear algebra for the least-squares problems of the domain. */

const SINGULAR_PIVOT = 1e-15;

/**
 * @param a - First vector.
 * @param b - Second vector, at least as long as `a`.
 * @returns The dot product.
 */
export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
	let sum = 0;
	for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
	return sum;
}

/**
 * Solves `matrix · x = vector` by Gaussian elimination with partial pivoting.
 * Unknowns without a usable pivot are set to 0. The inputs are not modified.
 *
 * @param matrix - Square coefficient matrix.
 * @param vector - Right-hand side.
 * @returns The solution `x`.
 */
export function solveLinearSystem(matrix: number[][], vector: number[]): number[] {
	const augmented = matrix.map((row, i) => [...row, vector[i]]);
	eliminateBelowDiagonal(augmented);
	return substituteBack(augmented);
}

function eliminateBelowDiagonal(rows: number[][]): void {
	const size = rows.length;
	for (let column = 0; column < size; column++) {
		let pivot = column;
		for (let row = column + 1; row < size; row++)
			if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
		[rows[column], rows[pivot]] = [rows[pivot], rows[column]];
		if (Math.abs(rows[column][column]) < SINGULAR_PIVOT) continue;
		for (let row = column + 1; row < size; row++) {
			const factor = rows[row][column] / rows[column][column];
			for (let k = column; k <= size; k++) rows[row][k] -= factor * rows[column][k];
		}
	}
}

function substituteBack(rows: number[][]): number[] {
	const size = rows.length;
	const solution = new Array<number>(size).fill(0);
	for (let row = size - 1; row >= 0; row--) {
		let rest = rows[row][size];
		for (let k = row + 1; k < size; k++) rest -= rows[row][k] * solution[k];
		const diagonal = rows[row][row];
		solution[row] = Math.abs(diagonal) < SINGULAR_PIVOT ? 0 : rest / diagonal;
	}
	return solution;
}
