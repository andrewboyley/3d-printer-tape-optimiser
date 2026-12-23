/** @module Counts tape layers per bed cell so that a plan never exceeds the layer limit. */
import type { Rect } from './types.ts';

const CELL_SIZE = 10;

/** Layer count of every 10 mm cell of the bed, judged at the cell centre. */
export class LayerCoverage {
	private readonly columns: number;
	private readonly rows: number;
	private readonly layers: Int16Array;

	/**
	 * @param bedWidth - Bed X size in mm.
	 * @param bedDepth - Bed Y size in mm.
	 * @param maxLayers - Highest allowed stack.
	 */
	constructor(
		bedWidth: number,
		bedDepth: number,
		private readonly maxLayers: number
	) {
		this.columns = Math.ceil(bedWidth / CELL_SIZE);
		this.rows = Math.ceil(bedDepth / CELL_SIZE);
		this.layers = new Int16Array(this.columns * this.rows);
	}

	/**
	 * @param rect - Area of a strip.
	 * @returns Indices of the cells whose centre the strip covers.
	 */
	cellsUnder(rect: Rect): number[] {
		const cells: number[] = [];
		for (let row = 0; row < this.rows; row++) {
			const y = (row + 0.5) * CELL_SIZE;
			if (y < rect.y0 || y > rect.y1) continue;
			for (let column = 0; column < this.columns; column++) {
				const x = (column + 0.5) * CELL_SIZE;
				if (x >= rect.x0 && x <= rect.x1) cells.push(row * this.columns + column);
			}
		}
		return cells;
	}

	/**
	 * @param cells - Result of {@link cellsUnder}.
	 * @returns Whether one more layer there stays within the limit.
	 */
	hasRoomFor(cells: readonly number[]): boolean {
		return cells.every((cell) => this.layers[cell] + 1 <= this.maxLayers);
	}

	/** @param cells - Cells that gain a layer. */
	add(cells: readonly number[]): void {
		for (const cell of cells) this.layers[cell]++;
	}

	/** @param cells - Cells that lose a layer. */
	remove(cells: readonly number[]): void {
		for (const cell of cells) this.layers[cell]--;
	}
}
