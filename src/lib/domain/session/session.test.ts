/** Session transitions, ported from the original self-test's session walk-through. */
import { describe, expect, it } from 'vitest';
import { measurementGrid } from '../sampling.ts';
import { changeSettings } from '../settings.ts';
import { tapedHeights, TRUE_MODEL } from '../testing/synthetic-bed.ts';
import { finishLineScan, recordMeasurement, startLineScan } from './measurements.ts';
import type { MeasurementKind } from './state.ts';
import {
	createSession,
	screwPlan,
	type SessionState,
	type Transition,
	hasMeasurement,
	isCalibrated,
	lineScanOpen,
	piecesSinceLineScan
} from './state.ts';
import { movePieceSide, placePiece, removePiece } from './pieces.ts';
import { replan } from './fitting.ts';

const reach = { x0: 10, x1: 225, y0: 10, y1: 225 };

const tilting = (state: SessionState): SessionState => ({
	...state,
	settings: changeSettings(state.settings, { allowTilt: true })
});

function measure(state: SessionState, kind: MeasurementKind = 'grid', temperature = 0): Transition {
	const grid = measurementGrid(state.settings, reach);
	return recordMeasurement(state, kind, {
		...grid,
		takenAt: 0,
		heights: tapedHeights(grid.points, state.placed),
		bedTemperature: temperature
	});
}

const planned = measure(tilting(createSession())).state;
const firstId = planned.planned[0].id;
const verified = measure(placePiece(planned, firstId)).state;

describe('measure, place, measure again', () => {
	it('plans from the first measurement without fitting', () => {
		expect(planned.planned.length).toBeGreaterThan(1);
		expect(planned.rounds).toHaveLength(0);
		expect(planned.fitted).toBeNull();
	});

	it('fits the model from the round', () => {
		expect(verified.rounds).toHaveLength(1);
		expect(verified.placed[0].pending).toBe(false);
		expect(Math.abs(verified.fitted!.height - TRUE_MODEL.height)).toBeLessThan(0.01);
	});

	it.each(['grid', 'mesh'] as const)('rejects a %s taken at another temperature', (kind) => {
		const taped = placePiece(verified, verified.planned[0].id);
		const { state, notices } = measure(taped, kind, 60);
		expect(state.rounds).toHaveLength(1);
		expect(notices.join()).toContain('Temperature differs');
		expect(state.placed.every((piece) => !piece.pending)).toBe(true);
	});

	it('starts a new baseline when the grid points change', () => {
		const coarse = tilting(verified);
		coarse.settings = { ...coarse.settings, gridColumns: 5 };
		const { state, notices } = measure(placePiece(coarse, coarse.planned[0].id));
		expect(state.rounds).toHaveLength(1);
		expect(notices.join()).toContain('Grid points changed');
	});

	it('gives a turn for every screw', () => {
		const screws = [
			{ name: 'a', x: 20, y: 20 },
			{ name: 'b', x: 200, y: 20 }
		];
		const state = { ...verified, settings: { ...verified.settings, screws } };
		expect(screwPlan(state)!.map((turn) => turn.name)).toEqual(['a', 'b']);
		expect(screwPlan(createSession())).toBeNull();
	});
});

describe('correcting a piece', () => {
	const left = verified.placed[0].x0;

	it('refuses an empty piece and changes nothing', () => {
		expect(() => movePieceSide(verified, firstId, 'x0', 1e4)).toThrow('Right must exceed');
		expect(verified.placed[0].x0).toBe(left);
	});

	it('refits the rounds that measured it', () => {
		const { state, notices } = movePieceSide(verified, firstId, 'x0', left + 5);
		expect(notices[0]).toContain('position corrected');
		expect(state.fitted).not.toEqual(verified.fitted);
	});
});

describe('removing a piece', () => {
	it('keeps pieces that have been measured', () => {
		expect(removePiece(verified, firstId).state).toBe(verified);
	});

	it('drops the rounds and line scan that included it', () => {
		const fresh = replan(verified);
		const grid = measurementGrid(fresh.settings, reach);
		const before = startLineScan(
			fresh,
			grid.points,
			tapedHeights(grid.points, fresh.placed),
			fresh.planned[0].id
		);
		expect(() => finishLineScan(before, [])).toThrow('placed first');
		const secondId = before.planned[0].id;
		const taped = placePiece(before, secondId);
		const scanned = finishLineScan(taped, tapedHeights(grid.points, taped.placed)).state;
		expect(scanned.rounds).toHaveLength(verified.rounds.length + 1);
		const { state, notices } = removePiece(
			{
				...scanned,
				placed: scanned.placed.map((p) => (p.id === secondId ? { ...p, pending: true } : p))
			},
			secondId
		);
		expect(state.rounds).toHaveLength(verified.rounds.length);
		expect(state.lineScan).toBeNull();
		expect(state.rounds.every((round) => !round.addedIds.includes(secondId))).toBe(true);
		expect(notices[0]).toContain('dropped 1 fit round');
	});
});

describe('session predicates', () => {
	const piece = { id: 1, number: 1, x0: 0, x1: 100, y0: 0, y1: 48 };
	const scan = { points: [], before: [], after: null, placedIdsBefore: [] };

	it('tells an open line scan from a finished one', () => {
		const state = createSession();
		expect([hasMeasurement(state), lineScanOpen(state), isCalibrated(state)]).toEqual([
			false,
			false,
			false
		]);
		const open = { ...state, lineScan: scan };
		expect([lineScanOpen(open), isCalibrated(open)]).toEqual([true, false]);
		const closed = { ...state, lineScan: { ...scan, after: [] } };
		expect([lineScanOpen(closed), isCalibrated(closed)]).toEqual([false, true]);
	});

	it('lists the pieces stuck since the "before" scan', () => {
		const state = { ...createSession(), placed: [{ ...piece, pending: true }] };
		expect(piecesSinceLineScan(state)).toEqual([]);
		expect(piecesSinceLineScan({ ...state, lineScan: scan })).toEqual(state.placed);
		const under = { ...scan, placedIdsBefore: [1] };
		expect(piecesSinceLineScan({ ...state, lineScan: under })).toEqual([]);
	});
});
