/** Session transitions, ported from the original self-test's session walk-through. */
import { describe, expect, it } from 'vitest';
import { measurementGrid } from '../sampling.ts';
import { predictedRise } from '../tape-model.ts';
import { changeSettings } from '../settings.ts';
import { decodeSessionFile, encodeSession } from '../session-codec.ts';
import { tapedHeights, TRUE_MODEL } from '../testing/synthetic-bed.ts';
import { recordMeasurement } from './measurements.ts';
import type { MeasurementKind } from './state.ts';
import { createSession, screwPlan, type SessionState, type Transition } from './state.ts';
import { movePieceSide, placePiece, removePiece } from './pieces.ts';
import {
	judgeRounds,
	owedMeasurement,
	planRequest,
	refit,
	rejectionOf,
	replan
} from './fitting.ts';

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
	it('never reuses a superseded comparison after settings change and reload', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const rise = before.points.map((point) => predictedRise(taped.placed, point, TRUE_MODEL));
		const settings = { ...taped.settings, probeNoise: 1 };
		const rejected = recordMeasurement({ ...taped, settings }, 'grid', {
			...before,
			heights: before.heights.map((z, i) => z + rise[i])
		}).state;
		expect(judgeRounds(rejected)[0].accepted).toBe(false);
		const retry = recordMeasurement(rejected, 'grid', {
			...before,
			heights: before.heights.map((z, i) => z + rise[i] + 0.001)
		}).state;
		const changed = refit({ ...retry, settings: { ...settings, probeNoise: 0.003 } }).state;
		const saved = JSON.parse(encodeSession(changed));
		expect(saved.rounds[0].retired).toBe(true);
		const loaded = decodeSessionFile(JSON.stringify(saved)).state;
		expect(judgeRounds(loaded).map((fit) => fit.accepted)).toEqual([false, true]);
		expect(loaded.fitted!.sampleCount).toBe(before.points.length);
		expect(loaded.rounds[0].rise).toEqual(rejected.rounds[0].rise);
	});
	it('preserves original saved parameters when a different fit is accepted on load', () => {
		const old = {
			...verified,
			fitted: { height: 0.2, bridgingLength: 80, rms: 0.01, sampleCount: 144 }
		};
		const loaded = decodeSessionFile(encodeSession(old)).state;
		expect(loaded.fitted!.height).toBeCloseTo(TRUE_MODEL.height, 2);
		const exported = JSON.parse(encodeSession(loaded));
		expect(exported.originalParams).toEqual(JSON.parse(encodeSession(old)).params);
	});
	it('starts a fresh baseline after an ambiguous legacy comparison without deleting history', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = { ...before, heights: before.heights.map((z, i) => z + 0.03 * Math.sin(i * 2.71)) };
		const file = JSON.parse(encodeSession(recordMeasurement(taped, 'grid', bad).state));
		delete file.rounds[0].baseline;
		delete file.rounds[0].after;
		file.grids.unshift({ ...file.grids[0], temp: 60 }, { ...file.grids[1], temp: 60 });
		const loaded = decodeSessionFile(JSON.stringify(file)).state;
		const next = recordMeasurement(loaded, 'grid', {
			...bad,
			heights: bad.heights.map((z) => z + 0.001)
		}).state;
		expect(next.rounds).toHaveLength(1);
		expect(owedMeasurement(next)).toBeNull();
		expect(owedMeasurement(decodeSessionFile(encodeSession(next)).state)).toBeNull();
	});
	it('does not retry old pieces after additional tape and an incompatible measurement', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = { ...before, heights: before.heights.map((z, i) => z + 0.03 * Math.sin(i * 2.71)) };
		const rejected = planned_(recordMeasurement(taped, 'grid', bad)).state;
		const more = placePiece(rejected, rejected.planned[0].id);
		const incompatible = recordMeasurement(more, 'grid', { ...bad, bedTemperature: 60 }).state;
		const restored = decodeSessionFile(encodeSession(incompatible)).state;
		const again = recordMeasurement(restored, 'grid', {
			...before,
			heights: before.heights.map(
				(z, i) => z + predictedRise(more.placed, before.points[i], TRUE_MODEL)
			)
		}).state;
		expect(again.rounds).toHaveLength(1);
		expect(owedMeasurement(again)).toBeNull();
	});
	it('rejects a baseline link redirected to another matching comparison', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = before;
		const rejected = recordMeasurement(taped, 'grid', bad).state;
		const file = JSON.parse(encodeSession(rejected));
		const shift = (g: (typeof file.grids)[number]) => ({ ...g, z: g.z.map(() => 1) });
		file.grids.unshift(shift(file.grids[0]), shift(file.grids[1]));
		file.rounds[0].baseline = 0;
		file.rounds[0].after = 3;
		expect(() => decodeSessionFile(JSON.stringify(file))).toThrow(/baseline/i);
	});
	it('does not use legacy saved parameters without recorded rounds', () => {
		const saved = { ...verified, rounds: [] };
		const loaded = decodeSessionFile(encodeSession(saved)).state;
		expect(loaded.fitted).toBeNull();
		expect(JSON.parse(encodeSession(loaded)).params).toEqual(
			JSON.parse(encodeSession(saved)).params
		);
	});
	it.each(['out of range', 'wrong points', 'wrong temperature', 'wrong rise'])(
		'rejects an imported baseline link with %s without changing the file',
		(kind) => {
			const file = JSON.parse(encodeSession(verified));
			if (kind === 'out of range') file.rounds[0].baseline = 999;
			if (kind === 'wrong points') file.grids[0].pts[0][0] += 1;
			if (kind === 'wrong temperature') file.grids[0].temp += 10;
			if (kind === 'wrong rise') file.rounds[0].dz[0] += 0.1;
			const text = JSON.stringify(file);
			expect(() => decodeSessionFile(text)).toThrow(/baseline/i);
			expect(JSON.stringify(file)).toBe(text);
		}
	);
	it('does not guess an ambiguous legacy baseline and explains what to do', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = { ...before, heights: before.heights.map((z, i) => z + 0.03 * Math.sin(i * 2.71)) };
		const rejected = recordMeasurement(taped, 'grid', bad).state;
		const file = JSON.parse(encodeSession(rejected));
		delete file.rounds[0].baseline;
		delete file.rounds[0].after;
		file.grids.unshift({ ...file.grids[0], temp: 60 }, { ...file.grids[1], temp: 60 });
		const loaded = decodeSessionFile(JSON.stringify(file));
		expect(owedMeasurement(loaded.state)).not.toBeNull();
		expect(rejectionOf(loaded.state)!.reason).toMatch(/baseline.*export/i);
		const good = {
			...before,
			heights: before.heights.map(
				(z, i) => z + predictedRise(taped.placed, before.points[i], TRUE_MODEL)
			)
		};
		const retry = recordMeasurement(loaded.state, 'grid', good);
		expect(retry.state.rounds).toEqual([{ ...loaded.state.rounds[0], retired: true }]);
		expect(retry.notices.join(' ')).toMatch(/retired.*baseline/i);
	});
	it('rejects a four-point fit with no independent residual evidence', () => {
		const points: [number, number][] = [
			[0, 0],
			[200, 0],
			[0, 200],
			[200, 200]
		];
		const piece = { ...verified.placed[0], x0: 0, x1: 60, y0: 0, y1: 150 };
		const rise = points.map((point) => predictedRise([piece], point, TRUE_MODEL));
		const state = {
			...verified,
			placed: [piece],
			rounds: [{ kind: 'mesh' as const, points, rise, addedIds: [piece.id] }],
			fitted: null
		};
		expect(refit(state).state.fitted).toBeNull();
	});
	it('rejects a tape-shaped signal too weak to distinguish from probe noise', () => {
		const round = verified.rounds[0];
		const state = {
			...verified,
			settings: { ...verified.settings, probeNoise: 1 },
			rounds: [round],
			fitted: null
		};
		expect(refit(state).state.fitted).toBeNull();
	});
	it('retains saved fitted parameters if the new fit rejects the old round', () => {
		const round = {
			...verified.rounds[0],
			rise: verified.rounds[0].rise.map((_, i) => 0.03 * Math.sin(i * 2.71)),
			baseline: undefined,
			after: undefined
		};
		const saved = { ...verified, rounds: [round] };
		const loaded = decodeSessionFile(encodeSession(saved)).state;
		expect(loaded.fitted).toBeNull();
		expect(planRequest(loaded)!.options.height).toBe(saved.settings.tapeHeight);
		expect(JSON.parse(encodeSession(loaded)).params).toEqual(
			JSON.parse(encodeSession(saved)).params
		);
		expect(decodeSessionFile(encodeSession(loaded)).state.fitted).toBeNull();
		expect(loaded.rounds).toEqual(saved.rounds);
	});
	it('preserves incomplete rounds and measurements without fitting or retrying them after reload', () => {
		const saved = { ...verified, rounds: [{ ...verified.rounds[0], addedIds: [999999] }] };
		const loaded = decodeSessionFile(encodeSession(saved)).state;
		expect(loaded.rounds).toEqual(saved.rounds);
		expect(loaded.measurements).toEqual(saved.measurements);
		expect(loaded.fitted).toBeNull();
		expect(owedMeasurement(loaded)).toBeNull();
		expect(judgeRounds(loaded)[0].accepted).toBe(false);
		const changed = refit({ ...loaded, settings: { ...loaded.settings, probeNoise: 0.001 } }).state;
		const next = recordMeasurement(changed, 'grid', changed.measurements.at(-1)!).state;
		expect(next.rounds).toEqual(saved.rounds);
		expect(next.fitted).toBeNull();
		expect(decodeSessionFile(encodeSession(next)).state.rounds).toEqual(saved.rounds);
		expect(JSON.parse(encodeSession(loaded)).params).toEqual(
			JSON.parse(encodeSession(saved)).params
		);
	});
	it('keeps a partially missing legacy round out of refits while fitting complete rounds', () => {
		const incomplete = { ...verified.rounds[0], addedIds: [firstId, 999999] };
		const file = JSON.parse(
			encodeSession({ ...verified, rounds: [incomplete, verified.rounds[0]] })
		);
		delete file.rounds[0].baseline;
		delete file.rounds[0].after;
		const loaded = decodeSessionFile(JSON.stringify(file)).state;
		expect(loaded.rounds).toHaveLength(2);
		expect(loaded.rounds[0].rise).toEqual(incomplete.rise);
		expect(judgeRounds(loaded).map((fit) => fit.accepted)).toEqual([false, true]);
		expect(loaded.fitted!.sampleCount).toBe(verified.fitted!.sampleCount);
		expect(decodeSessionFile(encodeSession(loaded)).state.rounds).toEqual(loaded.rounds);
	});
	it('never reuses a missing historical strip id when replanning an old session', () => {
		const missingId =
			Math.max(
				...verified.placed.map((piece) => piece.id),
				...verified.planned.map((piece) => piece.id)
			) + 1;
		const historical = { ...verified.rounds[0], addedIds: [missingId] };
		const file = JSON.parse(
			encodeSession({ ...verified, rounds: [historical], nextId: missingId })
		);
		delete file.nextId;
		const loaded = decodeSessionFile(JSON.stringify(file)).state;
		const replanned = replan(loaded);
		expect(replanned.planned.length).toBeGreaterThan(0);
		expect(replanned.planned.every((piece) => piece.id > missingId)).toBe(true);
		const placed = placePiece(replanned, replanned.planned[0].id);
		const refitted = refit(placed).state;
		expect(judgeRounds(refitted)[0].accepted).toBe(false);
		expect(owedMeasurement(refitted)).toBeNull();
		const reopened = decodeSessionFile(encodeSession(refitted)).state;
		expect(reopened.rounds).toEqual([historical]);
		expect(reopened.measurements).toEqual(verified.measurements);
		expect(judgeRounds(reopened)[0].accepted).toBe(false);
	});
	it.each(['planned only', 'placed and planned', 'duplicate placed'])(
		'keeps an ambiguous %s strip reference as retired history across placement and reload',
		(conflict) => {
			const piece = verified.placed[0];
			const historical = verified.rounds[0];
			const saved = {
				...verified,
				placed:
					conflict === 'planned only'
						? []
						: conflict === 'duplicate placed'
							? [piece, { ...piece }]
							: [piece],
				planned: conflict === 'duplicate placed' ? [] : [{ ...piece }],
				rounds: [historical]
			};
			const loaded = decodeSessionFile(encodeSession(saved)).state;
			expect(loaded.placed).toHaveLength(saved.placed.length);
			expect(loaded.planned).toHaveLength(saved.planned.length);
			expect(loaded.rounds[0]).toEqual({ ...historical, retired: true });
			const placed = conflict === 'duplicate placed' ? loaded : placePiece(loaded, piece.id);
			const changed = refit({
				...placed,
				settings: { ...placed.settings, probeNoise: 0.001 }
			}).state;
			expect(judgeRounds(changed)[0].accepted).toBe(false);
			expect(owedMeasurement(changed)).toBeNull();
			const reopened = decodeSessionFile(encodeSession(changed)).state;
			expect(reopened.rounds[0]).toEqual({ ...historical, retired: true });
			expect(judgeRounds(reopened)[0].accepted).toBe(false);
			expect(reopened.measurements).toEqual(verified.measurements);
		}
	);
	it.each(['temperature', 'grid'])(
		'resumes a rejected retry after an incompatible %s and reload',
		(kind) => {
			const taped = placePiece(planned, firstId);
			const before = taped.measurements.at(-1)!;
			const bad = {
				...before,
				heights: before.heights.map((z, i) => z + 0.03 * Math.sin(i * 2.71))
			};
			const rejected = recordMeasurement(taped, 'grid', bad).state;
			const incompatible =
				kind === 'temperature'
					? { ...bad, bedTemperature: 60, heights: bad.heights.map((z) => z + 0.01) }
					: {
							...bad,
							points: bad.points.map(([x, y], i): [number, number] => [x + (i === 0 ? 1 : 0), y])
						};
			const interrupted = recordMeasurement(rejected, 'grid', incompatible).state;
			const restored = decodeSessionFile(encodeSession(interrupted)).state;
			expect(owedMeasurement(restored)).not.toBeNull();
			const good = {
				...before,
				heights: before.heights.map(
					(z, i) => z + predictedRise(taped.placed, before.points[i], TRUE_MODEL)
				)
			};
			const retried = recordMeasurement(restored, 'grid', good).state;
			expect(retried.rounds).toHaveLength(2);
			expect(retried.fitted!.height).toBeCloseTo(TRUE_MODEL.height, 3);
		}
	);
	it('retries a rejected measurement against the original baseline without losing the rejected round', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = { ...before, heights: before.heights.map((z, i) => z + 0.03 * Math.sin(i * 2.71)) };
		const rejected = recordMeasurement(taped, 'grid', bad).state;
		const restored = decodeSessionFile(encodeSession(rejected)).state;
		const good = {
			...before,
			heights: before.heights.map(
				(z, i) => z + predictedRise(taped.placed, before.points[i], TRUE_MODEL)
			)
		};
		const retried = recordMeasurement(restored, 'grid', good).state;
		expect(retried.rounds).toHaveLength(2);
		expect(retried.rounds[0]).toEqual({ ...rejected.rounds[0], retired: true });
		expect(retried.rounds[1].addedIds).toEqual(rejected.rounds[0].addedIds);
		expect(retried.fitted!.height).toBeCloseTo(TRUE_MODEL.height, 3);
		expect(owedMeasurement(retried)).toBeNull();
	});
	it('retries again after a second rejected measurement and reopening', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = (scale: number) => ({
			...before,
			heights: before.heights.map((z, i) => z + scale * Math.sin(i * 2.71))
		});
		const first = recordMeasurement(taped, 'grid', bad(0.03)).state;
		const second = recordMeasurement(first, 'grid', bad(0.04)).state;
		const restored = decodeSessionFile(encodeSession(second)).state;
		const good = {
			...before,
			heights: before.heights.map(
				(z, i) => z + predictedRise(taped.placed, before.points[i], TRUE_MODEL)
			)
		};
		const retried = recordMeasurement(restored, 'grid', good).state;
		expect(retried.rounds).toHaveLength(3);
		expect(retried.fitted!.height).toBeCloseTo(TRUE_MODEL.height, 3);
	});
	it('compares newly stuck tape with the latest measurement, not the owed baseline', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = { ...before, heights: before.heights.map((z, i) => z + 0.03 * Math.sin(i * 2.71)) };
		const rejected = planned_(recordMeasurement(taped, 'grid', bad)).state;
		const more = placePiece(rejected, rejected.planned[0].id);
		const { state, notices } = recordMeasurement(more, 'grid', before);
		expect(state.rounds[0].retired).toBe(true);
		expect(state.rounds[1]).toMatchObject({
			baseline: 1,
			after: 2,
			addedIds: [more.placed.at(-1)!.id]
		});
		expect(notices[0]).toMatch(/retired.*baseline/i);
	});
	it('says when the points changed even with no tape to learn from', () => {
		const before = planned.measurements.at(-1)!;
		const points = before.points.map(([x, y]): [number, number] => [x + 1, y]);
		const { state, notices } = recordMeasurement(planned, 'grid', { ...before, points });
		expect(state.rounds).toEqual([]);
		expect(notices).toEqual([expect.stringContaining('Grid points changed')]);
	});
	it('does not retry against an incompatible grid or temperature', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = { ...before, heights: before.heights.map((z, i) => z + 0.03 * Math.sin(i * 2.71)) };
		const rejected = recordMeasurement(taped, 'grid', bad).state;
		const hot = recordMeasurement(rejected, 'grid', { ...before, bedTemperature: 60 }).state;
		expect(hot.rounds).toEqual(rejected.rounds);
		const points = before.points.map(([x, y], i): [number, number] => [x + (i === 0 ? 1 : 0), y]);
		const changed = recordMeasurement(rejected, 'grid', { ...before, points }).state;
		expect(changed.rounds).toEqual(rejected.rounds);
	});
	it('accepts a retry whose heights match an incompatible-grid measurement', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = { ...before, heights: before.heights.map((z, i) => z + 0.03 * Math.sin(i * 2.71)) };
		const rejected = recordMeasurement(taped, 'grid', bad).state;
		const good = {
			...before,
			heights: before.heights.map(
				(z, i) => z + predictedRise(taped.placed, before.points[i], TRUE_MODEL)
			)
		};
		const shifted = {
			...good,
			points: good.points.map(([x, y], i): [number, number] => [x + (i === 0 ? 1 : 0), y])
		};
		const interrupted = recordMeasurement(rejected, 'grid', shifted).state;
		const retried = recordMeasurement(interrupted, 'grid', good).state;
		expect(retried.rounds).toHaveLength(2);
		expect(retried.fitted!.height).toBeCloseTo(TRUE_MODEL.height, 3);
	});
	it('ignores incompatible-temperature lookalikes when selecting the retry baseline', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const bad = { ...before, heights: before.heights.map((z, i) => z + 0.03 * Math.sin(i * 2.71)) };
		const rejected = recordMeasurement(taped, 'grid', bad).state;
		const hotA = recordMeasurement(rejected, 'grid', { ...before, bedTemperature: 60 }).state;
		const hotB = recordMeasurement(hotA, 'grid', { ...bad, bedTemperature: 60 }).state;
		const restored = decodeSessionFile(encodeSession(hotB)).state;
		const good = {
			...before,
			heights: before.heights.map(
				(z, i) => z + predictedRise(taped.placed, before.points[i], TRUE_MODEL)
			)
		};
		const retried = recordMeasurement(restored, 'grid', good).state;
		expect(retried.rounds).toHaveLength(2);
		expect(retried.fitted!.height).toBeCloseTo(TRUE_MODEL.height, 3);
	});
	it('retries against the recorded baseline when an earlier round-shaped pair is identical', () => {
		const taped = placePiece(planned, firstId);
		const baseline = taped.measurements.at(-1)!;
		const hot = { ...baseline, bedTemperature: 60 };
		const withHistory = { ...taped, measurements: [hot, hot, baseline] };
		const rejected = recordMeasurement(withHistory, 'grid', baseline).state;
		const restored = decodeSessionFile(encodeSession(rejected)).state;
		const good = {
			...baseline,
			heights: baseline.heights.map(
				(z, i) => z + predictedRise(taped.placed, baseline.points[i], TRUE_MODEL)
			)
		};
		const retried = recordMeasurement(restored, 'grid', good).state;
		expect(retried.rounds).toHaveLength(2);
		expect(retried.fitted!.height).toBeCloseTo(TRUE_MODEL.height, 3);
	});
	it('learns tape far from both guesses and recovers a saved rejected round', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const added = taped.placed.filter((piece) => piece.pending);
		const heights = before.heights.map(
			(height, i) =>
				height + predictedRise(added, before.points[i], { height: 0.13, bridgingLength: 12.5 })
		);
		const learned = recordMeasurement(taped, 'grid', { ...before, heights }).state;
		expect(learned.fitted!.height).toBeCloseTo(0.13, 2);
		expect(learned.fitted!.bridgingLength).toBe(12.5);
		const saved = { ...learned, fitted: null };
		const restored = decodeSessionFile(encodeSession(saved)).state;
		expect(restored.fitted!.height).toBeCloseTo(0.13, 2);
		expect(restored.rounds).toEqual(saved.rounds);
		expect(restored.measurements).toEqual(saved.measurements);
		expect(restored.placed).toEqual(saved.placed);
		expect(restored.settings).toEqual(saved.settings);
	});
	it('learns a six-piece validation with two double-layer strips', () => {
		const pieces = [0, 1, 2, 3, 4, 5].map((i) => ({
			id: 220 + i,
			number: [1, 2, 2, 3, 3, 4][i],
			pending: true,
			x0: [30, 65, 65, 105, 105, 150][i],
			x1: [50, 85, 85, 125, 125, 170][i],
			y0: 30,
			y1: 190,
			width: 20
		}));
		const before = planned.measurements.at(-1)!;
		const heights = before.heights.map(
			(height, i) =>
				height +
				predictedRise(pieces, before.points[i], {
					height: 0.089045,
					bridgingLength: 12.5
				})
		);
		const state = { ...planned, placed: pieces };
		const learned = recordMeasurement(state, 'grid', { ...before, heights }).state;
		expect(learned.fitted!.height).toBeCloseTo(0.089045, 3);
		expect(learned.fitted!.bridgingLength).toBe(12.5);
	});
	it('rejects a repeated measurement with no tape signal', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const result = recordMeasurement(taped, 'grid', before);
		expect(result.state.fitted).toBeNull();
		expect(result.notices.join(' ')).toContain('not used');
	});
	it('rejects a noisy change unrelated to the recorded tape', () => {
		const taped = placePiece(planned, firstId);
		const before = taped.measurements.at(-1)!;
		const heights = before.heights.map((height, i) => height + 0.03 * Math.sin(i * 2.71));
		const result = recordMeasurement(taped, 'grid', { ...before, heights });
		expect(result.state.fitted).toBeNull();
		expect(result.notices.join(' ')).toContain('not used');
	});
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
			{ name: 'b', x: 200, y: 20 },
			{ name: 'c', x: 100, y: 200 }
		];
		const state = { ...verified, settings: { ...verified.settings, screws } };
		expect(screwPlan(state)!.map((turn) => turn.name)).toEqual(['a', 'b', 'c']);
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

	it('keeps rounds that included it as history without fitting them', () => {
		const fresh = replan(verified);
		const secondId = fresh.planned[0].id;
		const taped = placePiece(fresh, secondId);
		const round = { kind: 'line' as const, points: [], rise: [], addedIds: [secondId] };
		const { state, notices } = removePiece(
			{ ...taped, rounds: [...taped.rounds, round] },
			secondId
		);
		expect(state.rounds).toEqual([...verified.rounds, round]);
		expect(judgeRounds(state).map((fit) => fit.accepted)).toEqual([true, false]);
		expect(owedMeasurement(state)).toBeNull();
		expect(notices[0]).toMatch(/retained.*history/i);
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
		expect(notices.join()).toMatch(/not used.*bed movement or probe noise/);
	});

	it('leaves the guesses when there is nothing else', () => {
		expect(bowed(planned).state.fitted).toBeNull();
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

	it('preserves a model an older version believed, on loading', () => {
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
		expect(owedMeasurement(state)).not.toBeNull();
		expect(notices.join()).toContain('not used:');
		expect(state.rounds).toHaveLength(temperature === 0 ? 3 : 2);
	});

	it('does not take the same mesh again as a new measurement', () => {
		const { state } = again(bowed(verified).state, 0);
		expect(rejectionOf(state)!.action).toContain('same mesh as before');
		expect(rejectionOf(state)!.reason).not.toContain('mm');
		expect(owedMeasurement(again(state).state)).not.toBeNull();
	});

	it('is derived from a saved session', () => {
		const rejected = bowed(verified).state;
		const reload = (state: SessionState) => decodeSessionFile(encodeSession(state)).state;
		expect(owedMeasurement(reload(rejected))).not.toBeNull();
		expect(owedMeasurement(reload(again(rejected).state))).not.toBeNull();
	});
});
