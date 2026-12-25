import { describe, expect, it } from 'vitest';
import { SessionFormatError } from './errors.ts';
import { measurementGrid } from './sampling.ts';
import { decodeSessionFile, decodeStoredSession, encodeSession } from './session-codec.ts';
import { planStale, replan } from './session/fitting.ts';
import { recordMeasurement } from './session/measurements.ts';
import { placePiece } from './session/pieces.ts';
import { createSession, type SessionState } from './session/state.ts';
import { DEFAULT_SETTINGS } from './settings.ts';
import { tapedHeights } from './testing/synthetic-bed.ts';

function sampleSession(): SessionState {
	const grid = measurementGrid(DEFAULT_SETTINGS, { x0: 10, x1: 225, y0: 10, y1: 225 });
	const measure = (state: SessionState) =>
		replan(
			recordMeasurement(state, 'grid', {
				...grid,
				takenAt: 1,
				heights: tapedHeights(grid.points, state.placed),
				bedTemperature: 0
			}).state
		);
	const planned = measure(createSession());
	return measure(placePiece(planned, planned.planned[0].id));
}

const saved = encodeSession(sampleSession());
/** The saved session with one thing wrong. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- deliberately writes junk
const broken = (damage: (file: any) => void): string => {
	const file = JSON.parse(saved);
	damage(file);
	return JSON.stringify(file);
};

describe('session files', () => {
	it('round-trips exactly, with the original key names', () => {
		expect(encodeSession(decodeSessionFile(saved).state)).toBe(saved);
		expect(Object.keys(JSON.parse(saved))).toEqual([
			'settings',
			'grids',
			'placed',
			'planned',
			'rounds',
			'params',
			'line',
			'planStats',
			'nextId'
		]);
	});

	it.each(['nope', 'null', '[]', '{}', '{"settings":{}}'])('rejects %s', (junk) => {
		expect(() => decodeSessionFile(junk)).toThrow(SessionFormatError);
	});

	it.each([
		['a short height list', broken((f) => f.grids[0].z.pop())],
		['a missing coordinate', broken((f) => (f.placed[0].x1 = null))],
		[
			'a piece whose front is behind its back',
			broken((f) => Object.assign(f.placed[0], { y0: 90, y1: 40 }))
		],
		[
			'a piece whose left is right of its right',
			broken((f) => Object.assign(f.placed[0], { x0: 90, x1: 40 }))
		],
		['a zero step', broken((f) => (f.settings.step = 0))],
		['a negative tape cost', broken((f) => (f.settings.tapeCost = -1))],
		['a negative piece cost', broken((f) => (f.settings.pieceCost = -1))],
		[
			'markup in a screw name',
			broken((f) => (f.settings.screws = [{ name: '<img>', x: 1, y: 1 }]))
		],
		['an unknown round kind', broken((f) => (f.rounds[0].kind = 'x'))]
	])('rejects %s', (_, text) => {
		expect(() => decodeSessionFile(text)).toThrow('Not a tape session');
	});

	it.each([
		['no', undefined],
		['a lagging', 2]
	])('never reuses a piece id when the file has %s counter', (_, nextId) => {
		const file = broken((f) => {
			f.placed[0].id = 40;
			f.planned[0].id = 41;
			f.nextId = nextId;
		});
		expect(decodeSessionFile(file).state.nextId).toBe(42);
	});

	it('keeps the piece price and the lengthwise cuts, and defaults them for older files', () => {
		const set = broken((f) => Object.assign(f.settings, { pieceCost: 5, halfWidth: false }));
		const { state } = decodeSessionFile(set);
		expect(state.settings).toMatchObject({ pieceCost: 5, allowHalfWidth: false });
		expect(JSON.parse(encodeSession(state)).settings).toMatchObject({
			pieceCost: 5,
			halfWidth: false
		});
		const older = broken((f) => {
			delete f.settings.pieceCost;
			delete f.settings.halfWidth;
		});
		expect(decodeSessionFile(older).state.settings).toMatchObject({
			pieceCost: 0,
			allowHalfWidth: true
		});
	});

	it('still opens values that could no longer be entered', () => {
		const old = broken((f) => Object.assign(f.settings, { maxLayers: 0, h: 5, BW: 23500 }));
		expect(decodeSessionFile(old).state.settings).toMatchObject({
			maxLayers: 0,
			tapeHeight: 5,
			bedWidth: 23500
		});
	});

	const probed = { pts: [[5, 0]], before: [0], ids: [], pieceId: 2 };

	it.each([
		['an open line scan', probed],
		['a finished line scan', { ...probed, after: [0.07], added: [1] }]
	])('loads an older session with %s and its round, and saves it again', (_, line) => {
		const round = { kind: 'line', points: [[5, 0]], dz: [0.07], added: [1] };
		const old = broken((f) => {
			f.line = line;
			f.rounds.push(round);
		});
		const before = JSON.parse(old);
		for (const decode of [decodeSessionFile, decodeStoredSession]) {
			const file = JSON.parse(encodeSession(decode(old).state));
			expect(file).toEqual({ ...before, line: null });
			expect(encodeSession(decode(JSON.stringify(file)).state)).toBe(JSON.stringify(file));
		}
	});

	it.each([
		['no', broken((f) => delete f.planStats.inputs)],
		['unreadable', broken((f) => (f.planStats.inputs = 'junk'))],
		['only some', broken((f) => (f.planStats.inputs = { tapeWidth: f.settings.W }))],
		['all', saved]
	])('knows what a plan with %s recorded inputs was made with', (_, file) => {
		for (const decode of [decodeSessionFile, decodeStoredSession]) {
			const { state } = decode(file);
			expect(planStale(state)).toBe(false);
			const settings = { ...state.settings, maxLayers: 1 };
			expect(planStale({ ...state, settings })).toBe(true);
			const { measurements, planned, placed } = decodeSessionFile(saved).state;
			expect(state).toMatchObject({ measurements, planned, placed });
		}
	});

	it('keeps what an older plan did record', () => {
		const file = broken((f) => (f.planStats.inputs = { maxLayers: 7 }));
		expect(planStale(decodeSessionFile(file).state)).toBe(true);
	});

	it('preserves rounds with stale ids left by older versions', () => {
		const stale = broken((f) => f.rounds.push({ ...f.rounds[0], added: [9999] }));
		const { state } = decodeSessionFile(stale);
		expect(state.rounds).toHaveLength(2);
		expect(state.rounds[1].addedIds).toEqual([9999]);
		expect(decodeSessionFile(encodeSession(state)).state.rounds).toEqual(state.rounds);
	});

	it.each([{ screws: 'A, 1, 2\nbad\nB, x, 4' }, { screwText: 'A, 1, 2\n<b>, 3, 4' }])(
		'converts screws saved as text: %o',
		(settings) => {
			const old = JSON.stringify({ settings, grids: [], placed: [], planned: [], rounds: [] });
			const { state } = decodeSessionFile(old);
			expect(state.settings.screws).toEqual([{ name: 'A', x: 1, y: 2 }]);
			expect(state.settings.screwsKnown).toBe(true);
		}
	);

	it('treats a stored session as already configured, unlike an imported file', () => {
		const partial = '{"settings":{"BW":220}}';
		expect(decodeStoredSession(partial).state.settings).toMatchObject({
			bedWidth: 220,
			geometryKnown: true
		});
		expect(() => decodeSessionFile(partial)).toThrow(SessionFormatError);
	});
});
