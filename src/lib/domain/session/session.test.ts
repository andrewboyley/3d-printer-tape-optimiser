/** Session transitions, ported from the original self-test's session walk-through. */
import { describe, expect, it } from 'vitest';
import { measurementGrid } from '../sampling.ts';
import { changeSettings } from '../settings.ts';
import { decodeSessionFile, encodeSession } from '../session-codec.ts';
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
import { owedMeasurement, refit, rejectionOf, replan, thicknessHint } from './fitting.ts';

const reach = { x0: 10, x1: 225, y0: 10, y1: 225 };

const tilting = (state: SessionState): SessionState => ({
	...state,
	settings: changeSettings(state.settings, { allowTilt: true })
});

/** As the app leaves a transition: planned. */
const planned_ = ({ state, notices }: Transition): Transition => ({
	state: replan(state),
	notices
});

function measure(state: SessionState, kind: MeasurementKind = 'grid', temperature = 0): Transition {
	const grid = measurementGrid(state.settings, reach);
	return planned_(
		recordMeasurement(state, kind, {
			...grid,
			takenAt: 0,
			heights: tapedHeights(grid.points, state.placed),
			bedTemperature: temperature
		})
	);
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

describe('a measurement far from the entered tape figures', () => {
	/** The next strip goes on while the bed bows by 0.1 mm, which looks like very thick tape. */
	function bowed(state: SessionState): Transition {
		const taped = placePiece(state, state.planned[0].id);
		const grid = measurementGrid(taped.settings, reach);
		const heights = tapedHeights(grid.points, taped.placed).map((z, i) => {
			const [x, y] = grid.points[i];
			return z - 0.1 * (((x - 117) / 117) ** 2 + ((y - 117) / 117) ** 2);
		});
		return planned_(
			recordMeasurement(taped, 'grid', {
				...grid,
				takenAt: 0,
				heights,
				bedTemperature: 0
			})
		);
	}

	it('keeps the previous model and says why', () => {
		const { state, notices } = bowed(verified);
		expect(state.rounds).toHaveLength(2);
		expect(state.fitted).toEqual(verified.fitted);
		expect(notices.join()).toMatch(/not used.*per layer; 0\.025 to 0\.080 mm was expected/);
	});

	it('leaves the guesses when there is nothing else', () => {
		expect(bowed(planned).state.fitted).toBeNull();
	});

	it('is used once the entered figures allow it', () => {
		const rounds = [{ ...verified.rounds[0], rise: verified.rounds[0].rise.map((z) => 2 * z) }];
		const thick = refit({ ...verified, rounds, fitted: null });
		expect(thick.state.fitted).toBeNull();
		const settings = changeSettings(thick.state.settings, { tapeHeight: 0.14 });
		const { fitted } = refit({ ...thick.state, settings }).state;
		expect(fitted!.height).toBeCloseTo(0.14, 2);
	});

	it('does not spoil a later good round', () => {
		const spoiled = bowed(verified).state;
		const taped = placePiece(spoiled, spoiled.planned[0].id);
		const before = taped.measurements.at(-1)!;
		const added = taped.placed.filter((piece) => piece.pending);
		const heights = tapedHeights(before.points, added).map(
			(z, i) => before.heights[i] + z - tapedHeights(before.points, [])[i]
		);
		const { state } = planned_(recordMeasurement(taped, 'grid', { ...before, heights }));
		expect(state.rounds).toHaveLength(3);
		expect(Math.abs(state.fitted!.height - TRUE_MODEL.height)).toBeLessThan(0.002);
	});

	it('drops a model an older version believed, on loading', () => {
		const spoiled = bowed(planned).state;
		const old = { ...spoiled, fitted: { height: 0.4, bridgingLength: 30, rms: 0, sampleCount: 9 } };
		expect(decodeSessionFile(encodeSession(old)).state.fitted).toBeNull();
		expect(decodeSessionFile(encodeSession(verified)).state.fitted).toEqual(verified.fitted);
	});

	it('does not fail on a round without points', () => {
		const rounds = [{ kind: 'grid' as const, points: [], rise: [], addedIds: [] }];
		expect(refit({ ...planned, rounds }).state.fitted).toBeNull();
	});

	/** A measurement with no tape added, a hair different from the last as probing always is. */
	function again(state: SessionState, shift = 0.001, temperature = 0): Transition {
		const last = state.measurements.at(-1)!;
		return planned_(
			recordMeasurement(state, 'grid', {
				...last,
				heights: last.heights.map((height) => height + shift),
				bedTemperature: temperature
			})
		);
	}

	it.each([
		['the same conditions', 0.001, 0],
		['another temperature', 0.001, 60]
	])('asks for one measurement, answered by one at %s', (_, shift, temperature) => {
		const rejected = bowed(verified).state;
		expect(owedMeasurement(rejected)).not.toBeNull();
		const { state, notices } = again(rejected, shift, temperature);
		expect(owedMeasurement(state)).toBeNull();
		expect(rejectionOf(state)).toBeNull();
		expect(notices.join()).not.toContain('not used:');
		expect(state.rounds).toHaveLength(2);
	});

	it('does not take the same mesh again as a new measurement', () => {
		const { state } = again(bowed(verified).state, 0);
		expect(rejectionOf(state)!.action).toContain('same mesh as before');
		expect(rejectionOf(state)!.reason).not.toContain('mm');
		expect(owedMeasurement(again(state).state)).toBeNull();
	});

	it('is derived from a saved session', () => {
		const rejected = bowed(verified).state;
		const reload = (state: SessionState) => decodeSessionFile(encodeSession(state)).state;
		expect(owedMeasurement(reload(rejected))).not.toBeNull();
		expect(owedMeasurement(reload(again(rejected).state))).toBeNull();
	});

	/** The next strip goes on and raises the bed `factor` times as much as the tests' tape. */
	function thick(state: SessionState, factor: number): SessionState {
		const taped = placePiece(state, state.planned[0].id);
		const last = taped.measurements.at(-1)!;
		const strip = taped.placed.filter((piece) => piece.pending);
		const bare = tapedHeights(last.points, []);
		const heights = tapedHeights(last.points, strip).map(
			(z, i) => last.heights[i] + factor * (z - bare[i])
		);
		return planned_(recordMeasurement(taped, 'grid', { ...last, heights })).state;
	}

	it('names the thickness the tape seems to have after two alike rejections', () => {
		const once = thick(planned, 2);
		expect(thicknessHint(once)).toBe('');
		const twice = thick(again(once).state, 2);
		expect(thicknessHint(twice)).toMatch(
			/about 0\.1[34]\d mm per layer.*Advanced: starting guesses/
		);
		expect(twice.settings.tapeHeight).toBe(0.05);
		expect(thicknessHint(again(twice).state)).not.toBe('');
		const changed = { ...twice, settings: changeSettings(twice.settings, { tapeHeight: 0.14 }) };
		expect(thicknessHint(changed)).toBe('');
	});

	it('gives no thickness for two rejections that disagree', () => {
		expect(thicknessHint(thick(again(thick(planned, 2)).state, 5))).toBe('');
	});

	it('names the spread only when that was the reason', () => {
		expect(rejectionOf(bowed(verified).state)!.reason).toContain('per layer');
		const settings = changeSettings(verified.settings, { bridgingLength: 200 });
		const spread = { ...bowed(verified).state, settings: { ...settings, tapeHeight: 0.07 } };
		const flat = { ...spread, rounds: [verified.rounds[0]] };
		const last = flat.measurements.slice(0, 2);
		expect(rejectionOf({ ...flat, measurements: last })!.reason).toContain('spread (ℓ)');
	});

	it.each([60, 0])(
		'asks for the whole bed once after a rejected line scan (%s °C)',
		(temperature) => {
			const grid = measurementGrid(planned.settings, reach);
			const taped = placePiece(planned, firstId);
			const bare = tapedHeights(grid.points, []);
			const tripled = tapedHeights(grid.points, taped.placed).map((z, i) => 3 * z - 2 * bare[i]);
			const before = startLineScan(planned, grid.points, bare, firstId);
			const scanned = finishLineScan({ ...before, placed: taped.placed }, tripled).state;
			expect(rejectionOf(scanned)!.action).toContain('line scan not used');
			const measured = planned_(
				recordMeasurement(scanned, 'grid', {
					...scanned.measurements[0],
					heights: tripled,
					bedTemperature: temperature
				})
			).state;
			expect(measured.rounds).toHaveLength(temperature ? 1 : 2);
			expect(owedMeasurement(measured)).toBeNull();
		}
	);
});
