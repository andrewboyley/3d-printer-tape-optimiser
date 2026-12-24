import { describe, expect, it } from 'vitest';
import { createSession, type SessionState } from '../../domain/session/state.ts';
import { progressOf, STRIPS_BEFORE_REMEASURE } from './steps.ts';

const piece = (number: number) => ({
	id: number,
	number,
	x0: 0,
	x1: 100,
	y0: number,
	y1: number + 48
});
const numbers = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, i) => from + i);
const printer = { connected: true, homed: true };
const offline = { connected: false, homed: false, offline: true };

/** `on` strips stuck and not yet measured, strips up to `total` still planned. */
function placing(on: number, total: number, change: Partial<SessionState> = {}): SessionState {
	return {
		...createSession(),
		measurements: [
			{
				points: [],
				columns: 0,
				rows: 0,
				x0: 0,
				x1: 0,
				y0: 0,
				y1: 0,
				heights: [],
				takenAt: 0,
				bedTemperature: 60
			}
		],
		planSummary: {
			before: { rms: 0, pv: 0 },
			after: { rms: 0, pv: 0 },
			residual: [],
			candidateCount: 0,
			inputs: createSession().settings
		},
		placed: numbers(1, on).map((n) => ({ ...piece(n), pending: true })),
		planned: numbers(on + 1, total).map(piece),
		...change
	};
}

const round = { kind: 'grid' as const, points: [], rise: [], addedIds: [1] };
const usual = 'stick the planned pieces and mark each one placed.';

describe('measuring again after the first strips', () => {
	it('is four strips', () => expect(STRIPS_BEFORE_REMEASURE).toBe(4));

	it('announces it while the first strips are stuck', () => {
		expect(progressOf(placing(0, 10), offline)).toMatchObject({
			current: 3,
			measureNow: false,
			next: 'stick the first 4 strips and mark each placed, then measure again.'
		});
		expect(progressOf(placing(3, 10), printer).next).toBe(
			'stick 1 more, mark it placed, then measure again.'
		);
		expect(progressOf(placing(2, 10), printer).next).toBe(
			'stick 2 more, mark them placed, then measure again.'
		);
	});

	it('says to measure now after the fourth, with step 4 current', () => {
		const done = progressOf(placing(4, 10), printer);
		expect(done).toMatchObject({
			current: 4,
			measureNow: true,
			next: '4 strips are on: put the sheet back and press Measure grid in step 1. Then follow the new plan.'
		});
		expect(done.steps.map((step) => step.state).slice(2)).toEqual(['todo', 'current']);
		expect(progressOf(placing(5, 10), offline).next).toBe(
			'5 strips are on: put the sheet back, probe a new mesh and paste it in step 1. Then follow the new plan.'
		);
	});

	it('sends a printer user from the plan to the tape', () => {
		expect(progressOf(placing(0, 10), printer).current).toBe(3);
		expect(progressOf(placing(0, 3), printer).next).toBe(usual);
	});

	it('still advises it when the only round is an unbelieved line of an older version', () => {
		const rounds = [{ ...round, kind: 'line' as const }];
		expect(progressOf(placing(4, 10, { rounds }), printer).measureNow).toBe(true);
	});

	it('asks a printer user whose mesh was not probed here for a new mesh', () => {
		const state = placing(4, 10);
		const measurements = [{ ...state.measurements[0], source: 'mesh t' }];
		expect(progressOf({ ...state, measurements }, printer).next).toContain('probe a new mesh');
	});

	it('asks for more, not the first, when a measurement taught nothing', () => {
		const state = placing(4, 10);
		const measured = state.placed.map((placed) => ({ ...placed, pending: false }));
		expect(progressOf({ ...state, placed: measured }, printer).next).toBe(
			'stick 4 more, mark them placed, then measure again.'
		);
	});

	it('asks to connect first where Measure grid is disabled without a connection', () => {
		const away = { connected: false, homed: false };
		for (const state of [placing(4, 10), placing(4, 4)])
			expect(progressOf(state, away).next).toContain('connect to the printer (top bar), ');
	});

	it('counts strips, not layers', () => {
		const state = placing(3, 10);
		const layer = { ...state.placed[0], id: 99 };
		expect(progressOf({ ...state, placed: [...state.placed, layer] }, printer).measureNow).toBe(
			false
		);
	});

	it('keeps counting pending strips through a re-plan', () => {
		const replanned = { planned: [piece(20), piece(21)] };
		expect(progressOf(placing(3, 3, replanned), printer).next).toContain('stick 1 more');
		expect(progressOf(placing(4, 4, replanned), printer).measureNow).toBe(true);
	});

	it.each([
		['a plan of four strips', placing(2, 4)],
		[
			'a fitted model',
			placing(4, 10, { fitted: { height: 0.05, bridgingLength: 30, rms: 0, sampleCount: 1 } })
		],
		['a fit that was rejected', placing(4, 10, { rounds: [round] })]
	])('behaves as before with %s', (_, state) => {
		expect(progressOf(state, printer)).toMatchObject({
			current: 3,
			measureNow: false,
			next: usual
		});
	});

	it('is the usual verify step once everything is on', () => {
		expect(progressOf(placing(4, 4), offline)).toMatchObject({
			current: 4,
			measureNow: false,
			next: 'put the sheet back, probe a new mesh and paste it in step 1.'
		});
	});

	it.each([
		['a printer', printer, 'press Measure grid'],
		['a pasted mesh', offline, 'probe a new mesh and paste it']
	])('sends to measuring after a rejected round, with %s, until measured', (_, where, how) => {
		const base = placing(0, 10, {
			placed: [{ ...piece(11), pending: false }],
			rounds: [{ ...round, points: [[50, 30]], rise: [1], addedIds: [11] }]
		});
		const at = (heights: number[]) => ({
			...base.measurements[0],
			points: [[50, 30] as [number, number]],
			heights
		});
		const rejected = progressOf({ ...base, measurements: [at([0]), at([1])] }, where);
		expect(rejected).toMatchObject({ current: 4, measureNow: true });
		expect(rejected.next).toContain(how);
		expect(rejected.next).toContain('before adding more tape');
		const after = progressOf({ ...base, measurements: [at([0]), at([1]), at([1.001])] }, where);
		expect(after).toMatchObject({ current: 3, measureNow: false, next: usual });
	});
});
