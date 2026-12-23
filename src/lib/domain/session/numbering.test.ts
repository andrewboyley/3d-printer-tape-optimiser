import { describe, expect, it } from 'vitest';
import { decodeSessionFile, encodeSession } from '../session-codec.ts';
import { measurementGrid } from '../sampling.ts';
import { DEFAULT_SETTINGS } from '../settings.ts';
import { tapedHeights } from '../testing/synthetic-bed.ts';
import { replan } from './fitting.ts';
import { recordMeasurement } from './measurements.ts';
import { numberStrips } from './numbering.ts';
import { placePiece, removePiece, unplacePiece } from './pieces.ts';
import { createSession, type SessionState } from './state.ts';

function planned(): SessionState {
	const grid = measurementGrid(DEFAULT_SETTINGS, { x0: 10, x1: 225, y0: 10, y1: 225 });
	const recorded = recordMeasurement(createSession(), 'grid', {
		...grid,
		takenAt: 1,
		heights: tapedHeights(grid.points, []),
		bedTemperature: 0
	});
	return replan(recorded.state);
}

const numbers = (pieces: { number: number }[]) => [...new Set(pieces.map((piece) => piece.number))];
const upTo = (n: number, from = 1) => Array.from({ length: n - from + 1 }, (_, i) => i + from);
const place = (state: SessionState, number: number) =>
	state.planned
		.filter((piece) => piece.number === number)
		.reduce((next, { id }) => placePiece(next, id), state);
const idOf = (state: SessionState, number: number) =>
	state.placed.find((piece) => piece.number === number)!.id;

describe('strip numbers', () => {
	const fresh = planned();
	const count = numbers(fresh.planned).length;

	it('runs from 1 without gaps, however often it plans', () => {
		expect(count).toBeGreaterThanOrEqual(5);
		expect(numbers(fresh.planned)).toEqual(upTo(count));
		expect(numbers(replan(replan(fresh)).planned)).toEqual(upTo(count));
	});

	it('gives stacked rectangles of one plan one number', () => {
		const rect = { x0: 0, x1: 48, y0: 0, y1: 100 };
		const stacked = numberStrips(
			[
				{ ...rect, id: 1 },
				{ ...rect, x0: 10, id: 2 },
				{ ...rect, id: 3 }
			],
			4
		);
		expect(stacked.map((piece) => piece.number)).toEqual([5, 6, 5]);
	});

	it('stays when placed in or out of order, undone or removed', () => {
		const state = place(place(place(fresh, 1), 2), 5);
		expect(numbers(state.placed)).toEqual([1, 2, 5]);
		expect(numbers(state.planned)).toEqual([3, 4, ...upTo(count, 6)]);
		const undone = unplacePiece(state, idOf(state, 2)).state;
		expect(numbers(undone.planned)).toEqual([2, 3, 4, ...upTo(count, 6)]);
		const removed = state.placed
			.filter((piece) => piece.number === 2)
			.reduce((next, { id }) => removePiece(next, id).state, state);
		expect(numbers(removed.placed)).toEqual([1, 5]);
		expect(numbers(removed.planned)).toEqual(numbers(state.planned));
	});

	it('returns an undone strip to its place in the plan', () => {
		const state = place(place(place(fresh, 1), 2), 5);
		const undone = unplacePiece(state, idOf(state, 5)).state;
		expect(numbers(undone.planned)).toEqual(upTo(count, 3));
	});

	it('continues a new plan after the highest placed number', () => {
		const state = replan(place(place(place(fresh, 1), 2), 5));
		expect(numbers(state.placed)).toEqual([1, 2, 5]);
		expect(numbers(state.planned)[0]).toBe(6);
	});

	it('is saved, and old or damaged files get stable ones', () => {
		const state = place(place(fresh, 2), 4);
		const saved = encodeSession(state);
		const load = (text: string) => decodeSessionFile(text).state;
		expect(load(saved).placed).toEqual(state.placed);
		expect(load(saved).planned).toEqual(state.planned);

		const edit = (change: (piece: { num?: unknown }) => void) => {
			const file = JSON.parse(saved);
			[...file.placed, ...file.planned].forEach(change);
			return load(JSON.stringify(file));
		};
		const old = edit((piece) => delete piece.num);
		const all = numbers([...old.placed, ...old.planned]).sort((a, b) => a - b);
		expect(all).toEqual(upTo(count));
		expect(load(encodeSession(old))).toEqual(old);
		for (const junk of ['7', 0, -1, 1.5, null, {}])
			expect(edit((piece) => (piece.num = junk)).planned).toEqual(old.planned);
	});
});
