import { gridEstimate } from './summaries.ts';
import { stoppingText } from './steps.ts';
import { coverageWarning, meshDescription } from './klipper-mesh.ts';
import { preparationQuestion } from './confirmations.ts';
import { stepDirection } from './keyboard.ts';
import { describe, expect, it } from 'vitest';
import { importMesh, previewMesh } from '../../application/import-mesh-text.ts';
import { measureGrid } from '../../application/measure-grid.ts';
import { placeStrip } from '../../application/pieces.ts';
import { updateSettings } from '../../application/session-files.ts';
import { createHarness } from '../../application/testing/harness.ts';
import { createSession, type SessionState } from '../../domain/session/state.ts';
import { NO_PRINTER } from '../../application/capabilities.ts';
import { KLIPPER_DOWN, printerReadiness } from '../../application/guards.ts';
import { MemoryStorage } from '../../infrastructure/memory-storage.ts';
import { commandBlockers, unavailableText } from './blockers.ts';
import { heatColour, heightMapOf, heightUnder, interpolate } from './height-map.ts';
import {
	mapLayout,
	rulerStep,
	markerAt,
	rulerGuides,
	snapToBed,
	toBed,
	toCanvas,
	placeGuideLabel,
	stripDimensions
} from './map-geometry.ts';
import { printerSummary } from './printer-summary.ts';
import {
	fitRows,
	measurementRows,
	planChange,
	planFigures,
	screwTweaks,
	tiltLeftOut
} from './reports.ts';
import { needsRulerCheck, referenceRow, toRows, toScrews, withNewRow } from './screw-rows.ts';
import { progressOf } from './steps.ts';
import {
	describeStrip,
	groupStrips,
	stackingOrder,
	steppedKey,
	stepperText,
	undoIds,
	peelable,
	stripAt,
	paintOrder,
	stripLook,
	type StripGroup,
	stripUnder,
	stackingNotes,
	type Note
} from './strips.ts';
import { stripTooltip } from './tooltip.ts';
import { unplaceAll, unplacePiece } from '../../domain/session/pieces.ts';

const piece = (id: number, x0: number, y0: number, width = 48, length = 100, number = id) => ({
	id,
	number,
	x0,
	x1: x0 + length,
	y0,
	y1: y0 + width
});
const groups = groupStrips(
	[{ ...piece(1, 0, 0), pending: true }],
	[piece(2, 10, 20), piece(3, 10, 20, 48, 100, 2), piece(4, 50, 30, 24, 100, 3)]
);
const grid = { x0: 0, x1: 10, y0: 0, y1: 10, columns: 2, rows: 2, points: [] };
const map = { grid, values: [0, 1, 2, 3], what: 'height' as const, planned: false, scale: 3 };

const session = (
	placed: SessionState['placed'],
	rounds: SessionState['rounds'] = []
): SessionState => ({ ...createSession(), placed, rounds });

const noteText = ({ before, strips, after }: Note) =>
	before + strips.map((group) => group.label).join(', ') + after;

describe('pointing at the map', () => {
	/** Badges of ✓1 and 2 overlap at x 8–10; both rectangles are elsewhere. */
	const badge = (key: string, left: number) => ({ key, left, top: 0, width: 10, height: 10 });
	const [two, three, one] = groups.all;
	const badges = [badge(one.key, 0), badge(two.key, 8)];
	/** Under strip 3, the topmost there. */
	const bed = [60, 35] as const;

	it('takes a strip number before the rectangle on top', () => {
		expect(stripAt(groups, bed)).toBe(three);
		expect(stripUnder(groups, badges, [2, 2], bed)).toBe(one);
		expect(stripUnder(groups, badges, [50, 50], bed)).toBe(three);
	});

	it('takes the number painted on top, and it stays there once highlighted', () => {
		const overlap = [9, 5] as const;
		const hit = stripUnder(groups, badges, overlap, bed)!;
		expect(hit).toBe(two);
		const order = paintOrder([one, two, three], null, one.key);
		expect(order).toEqual([two, three, one]);
		const repainted = order.map((group) => badge(group.key, group === one ? 0 : 8));
		expect(stripUnder(groups, repainted, overlap, bed)).toBe(one);
		expect(stripUnder(groups, repainted, overlap, bed)).toBe(one);
	});

	it('paints the selected strip above the rest and the hovered one above that', () => {
		expect(paintOrder([one, two, three], one.key, two.key)).toEqual([three, one, two]);
		expect(paintOrder([one, two, three], one.key, one.key)).toEqual([two, three, one]);
	});
});

describe('strips', () => {
	it('stacks identical rectangles and labels them by their number', () => {
		expect(groups.all.map((group) => group.label)).toEqual(['2', '3', '✓1']);
		expect(groups.planned[0].items).toHaveLength(2);
		expect(stripAt(groups, [200, 200])).toBeUndefined();
	});

	it('picks the strip on top of an overlap: the latest one stuck', () => {
		expect(stripAt(groups, [60, 35])?.label).toBe('3');
		expect(stripAt(groups, [20, 25])?.label).toBe('2');
		expect(stripAt(groups, [5, 5])?.label).toBe('✓1');
		expect(stackingOrder(groups).map((group) => group.label)).toEqual(['✓1', '2', '3']);
	});

	it('steps through all strips and wraps', () => {
		const [first, , last] = groups.all;
		expect(steppedKey(groups.all, null, 1)).toBe(first.key);
		expect(steppedKey(groups.all, null, -1)).toBe(last.key);
		expect(steppedKey(groups.all, last.key, 1)).toBe(first.key);
		expect(steppedKey([], null, 1)).toBeNull();
		expect(stepperText(groups, undefined)).toBe('2 strip(s) to place');
		expect(stepperText(groups, first)).toBe('Strip 2 · 2 left to place');
		expect(stepperText(groups, last)).toBe('Placed ✓1');
	});

	it('offers to undo only what has not been measured', () => {
		const placed = [{ ...piece(1, 0, 0), pending: true }];
		expect(undoIds(session(placed))).toEqual([1]);
		expect(
			undoIds(session(placed, [{ kind: 'line', points: [], rise: [], addedIds: [1] }]))
		).toEqual([]);
		expect(undoIds(session([{ ...piece(1, 0, 0), pending: false }]))).toEqual([]);
	});

	it('takes strips off from the top down', () => {
		const on = (id: number, x0: number) => ({ ...piece(id, x0, 0), pending: true });
		const state = session([on(1, 0), on(2, 50), on(3, 150)]);
		const [one, two] = groupStrips(state.placed, []).placed;
		expect(peelable(state, one)).toEqual([]);
		expect(undoIds(state, one)).toEqual([]);
		expect(() => unplacePiece(state, 1)).toThrow('Peel off ✓2 first');
		expect(peelable(state, two)).toEqual([state.placed[1]]);
		expect(undoIds(state, two)).toEqual([2]);
		expect(unplaceAll(state).state.placed).toEqual([]);
		const scanned = { kind: 'line' as const, points: [], rise: [], addedIds: [2] };
		expect(unplaceAll({ ...state, rounds: [scanned] }).state.placed).toHaveLength(2);
	});

	it('keeps numbers and colours as strips are placed, and steps through placed ones in order', () => {
		const placed = [3, 1].map((id) => ({ ...piece(id, id * 60, 0), pending: true }));
		const mixed = groupStrips(placed, [piece(2, 120, 0)]);
		expect(mixed.all.map((group) => group.label)).toEqual(['2', '✓1', '✓3']);
		expect(mixed.planned[0].colour).toBe(groupStrips([], [piece(2, 120, 0)]).all[0].colour);
	});

	it('keeps a later layer on a placed rectangle apart, and undoes it alone', () => {
		const pending = { ...piece(1, 0, 0), pending: true };
		const later = piece(5, 0, 0);
		const added = groupStrips([pending], [later]);
		expect(added.all.map((group) => group.label)).toEqual(['5', '✓1']);
		expect(new Set(added.all.map((group) => group.key)).size).toBe(2);
		const both = [pending, { ...later, pending: true }];
		const [merged] = groupStrips(both, []).all;
		expect(merged.label).toBe('✓1,5');
		expect(undoIds(session(both), merged)).toEqual([5]);
	});

	it('describes size, layers, half width and overlaps', () => {
		const described = describeStrip(groups.planned[1], groups, 48);
		expect({ ...described, notes: described.notes.map(noteText) }).toEqual({
			size: '100 × 24 mm, runs left ↔ right',
			left: '50',
			front: '30',
			notes: ['half width: cut the roll lengthwise', 'sticks on top of ✓1, 2']
		});
	});

	it('says which strips go on top later', () => {
		const [note] = describeStrip(groups.placed[0], groups, 48).notes;
		expect(noteText(note)).toBe('2, 3 go on top later');
		expect(note.strips).toEqual(groups.planned);
	});

	it('fills the tooltip with position, heights and raise', () => {
		const tip = stripTooltip(groups.planned[0], {
			plannedCount: 2,
			map,
			rollWidth: 48,
			layerHeight: 0.05
		});
		expect(tip.title).toBe('Strip 2 · 2 left to place · 2 layers');
		expect(tip.rows.at(-1)?.value).toBe('about 0.100 mm (2 × 0.050)');
		expect(
			stripTooltip(groups.placed[0], {
				plannedCount: 2,
				map: null,
				rollWidth: 48,
				layerHeight: 0.05
			}).note
		).toBe('not measured yet');
	});
});

describe('height map', () => {
	it('interpolates bilinearly inside the grid only', () => {
		expect(interpolate(map, 5, 5)).toBe(1.5);
		expect(interpolate(map, 10, 10)).toBe(3);
		expect(interpolate(map, 11, 5)).toBeNull();
		expect(heightUnder(map, { x0: 0, x1: 10, y0: 0, y1: 10 })).toEqual({
			average: 1.5,
			low: 0,
			high: 3
		});
		expect(heightUnder(map, { x0: 20, x1: 30, y0: 0, y1: 10 })).toBeNull();
	});

	it('colours low blue, zero white, high red', () => {
		expect([-9, 0, 9].map((value) => heatColour(value, 1))).toEqual([
			'rgb(0,0,255)',
			'rgb(255,255,255)',
			'rgb(255,0,0)'
		]);
	});
});

describe('map geometry', () => {
	const layout = mapLayout({ bedWidth: 200, bedDepth: 200 }, 468, { width: 1400, height: 900 });

	it('gives the sizes of the back and right sides of a strip', () => {
		expect(stripDimensions({ x0: 10, x1: 110, y0: 20, y1: 44 })).toEqual([
			{ from: [10, 44], to: [110, 44], text: '100 mm' },
			{ from: [110, 20], to: [110, 44], text: '24 mm' }
		]);
	});

	it('converts both ways with the front at the bottom', () => {
		expect(layout.scale).toBe(2);
		expect(toCanvas(layout, [0, 0])).toEqual([34, 434]);
		expect(toBed(layout, toCanvas(layout, [30, 40]))).toEqual([30, 40]);
	});

	it('never widens the map past its box, and thins the ruler numbers of a large bed', () => {
		const huge = mapLayout({ bedWidth: 1000, bedDepth: 1000 }, 268, { width: 320, height: 700 });
		expect(huge.width).toBeLessThanOrEqual(268);
		expect(rulerStep(huge)).toBe(200);
		expect(rulerStep(layout)).toBe(50);
	});

	it('guides to the left and front edges, hits the topmost marker and snaps drops', () => {
		expect(rulerGuides({ x0: 10, x1: 30, y0: 0, y1: 20 })).toEqual([
			{ from: [0, 10], to: [10, 10], text: '10 mm' }
		]);
		const marker = [50, 50] as const;
		expect(markerAt(layout, [marker, marker, null], toCanvas(layout, marker))).toBe(1);
		expect(markerAt(layout, [marker], [0, 0])).toBe(-1);
		expect(snapToBed(layout, [-4, 30.3])).toEqual([0, 30.5]);
	});
});

describe('session figures', () => {
	const measured = async (): Promise<SessionState> => {
		const { context } = createHarness();
		await measureGrid(context);
		await context.planning.settled();
		placeStrip(context, context.store.state.planned[0].id);
		await measureGrid(context);
		await context.planning.settled();
		return context.store.state;
	};

	it('has nothing to show for an empty session', () => {
		const empty = createSession();
		expect(heightMapOf(empty, 'measured')).toBeNull();
		expect(measurementRows(empty)).toEqual([]);
		expect(screwTweaks(empty)).toEqual([]);
	});

	it('derives history, fit rows and the shown map from measurements', async () => {
		const state = await measured();
		expect(measurementRows(state).map((row) => row.change !== '')).toEqual([false, true]);
		expect(fitRows(state)).toMatchObject([{ kind: 'grid', pieces: expect.stringMatching(/^✓/) }]);
		expect(heightMapOf(state, 'planned')?.what).toBe('predicted');
		expect(heightMapOf(state, 'measured')?.what).toBe('height');
	});

	it('shows what was measured, what the placed tape makes of it and what all tape will', async () => {
		const { context } = createHarness();
		const flat = '0 0.1 0\n0 0.2 0\n0 0.1 0';
		importMesh(context, previewMesh(context, flat), {
			meshMin: [10, 10],
			meshMax: [220, 220],
			frontRowFirst: true,
			bedTemperature: 60
		});
		await context.planning.settled();
		const strip = { id: 90, number: 1, stripWidth: 48, x0: 90, x1: 140, y0: 60, y1: 180 };
		const state = { ...context.store.state, placed: [{ ...strip, pending: true }] };
		const [measuredNow, placed, all] = (['measured', 'placed', 'planned'] as const).map((mode) =>
			heightMapOf(state, mode)!
		);
		// The middle was measured at 0.2; the mean of the nine heights, 0.4 / 9, is taken off.
		expect(measuredNow.values[4]).toBeCloseTo(0.2 - 0.4 / 9, 6);
		expect(measuredNow.what).toBe('height');
		// Tape only raises the bed, here where the strip is.
		expect(placed.values[4]).toBeGreaterThan(measuredNow.values[4]);
		expect([placed.what, placed.planned]).toEqual(['predicted', false]);
		expect([all.what, all.planned]).toEqual(['predicted', true]);
	});

	it('says how much tilt is left to screws it does not know', async () => {
		const state = await measured();
		const latest = state.measurements.at(-1)!;
		const tilted = {
			...state,
			measurements: [{ ...latest, heights: latest.points.map(([x]) => x / 1000) }]
		};
		const screws = ['a', 'b', 'c'].map((name, i) => ({ name, x: 50 * i, y: i === 1 ? 90 : 10 }));
		const settings = { ...state.settings, screws };
		expect(Number(tiltLeftOut(tilted))).toBeGreaterThan(0.1);
		expect(tiltLeftOut({ ...tilted, settings })).toBe('');
		expect(screwTweaks({ ...tilted, settings })).toHaveLength(3);
		const inputs = { ...state.planSummary!.inputs, allowTilt: false };
		expect(tiltLeftOut({ ...tilted, planSummary: { ...state.planSummary!, inputs } })).toBe('');
	});

	it('marks a screw to leave alone only once the bed is measured', async () => {
		const screws = [
			{ name: 'low', x: 20, y: 20 },
			{ name: 'high', x: 200, y: 20 },
			{ name: 'mid', x: 100, y: 200 }
		];
		const unmeasured = createSession();
		unmeasured.settings = { ...unmeasured.settings, screws };
		expect(referenceRow(unmeasured, toRows(screws))).toBe(-1);

		const state = await measured();
		const latest = state.measurements.at(-1)!;
		const tilted = {
			...state,
			settings: { ...state.settings, screws },
			measurements: [{ ...latest, heights: latest.points.map(([x]) => x / 1000) }],
			placed: []
		};
		expect(referenceRow(tilted, toRows(screws))).toBe(2);
		expect(screwTweaks(tilted).filter((line) => line.includes('★'))).toEqual([
			expect.stringMatching(/^mid /)
		]);
		// A name saved with spaces around it, as older files may hold, is still marked.
		const spaced = screws.map((screw) => ({ ...screw, name: ` ${screw.name} ` }));
		const older = { ...tilted, settings: { ...tilted.settings, screws: spaced } };
		expect(referenceRow(older, toRows(spaced))).toBe(2);
		// A row still being typed does not unmark the screw the turns list names.
		expect(referenceRow(tilted, withNewRow(toRows(screws)))).toBe(2);
		// Rows that no longer line up with the saved screws mark nothing rather than the wrong one.
		expect(referenceRow(tilted, withNewRow(toRows(screws.slice(1))))).toBe(-1);
	});

	it('says to raise the low side and lower the high side, and which way to turn', () => {
		const points = [
			[20, 20],
			[200, 20],
			[20, 200],
			[200, 200]
		] as [number, number][];
		const screws = [
			{ name: 'left', x: 20, y: 100 },
			{ name: 'middle', x: 100, y: 100 },
			{ name: 'right', x: 200, y: 100 }
		];
		const settings = { ...createSession().settings, screws };
		// A bed that rises 0.001 mm per mm towards the right.
		const tilted = {
			...createSession(),
			settings: { ...settings, threadPitch: 0.5, clockwiseRaises: true },
			measurements: [
				{
					points,
					columns: 2,
					rows: 2,
					x0: 20,
					x1: 200,
					y0: 20,
					y1: 200,
					heights: [0.02, 0.2, 0.02, 0.2],
					takenAt: 0,
					bedTemperature: 60
				}
			]
		};
		expect(screwTweaks(tilted)).toEqual([
			expect.stringMatching(/^left: raise 0\.080 mm = clockwise .*58°/),
			expect.stringMatching(/^middle ★/),
			expect.stringMatching(/^right: lower 0\.100 mm = anticlockwise .*72°/)
		]);
	});

	it('walks the step tracker', async () => {
		const empty = progressOf(createSession(), { connected: false });
		expect(empty.next).toBe('connect to the printer (top bar).');
		expect(empty.steps.map((step) => step.state)).toEqual([
			'current',
			'locked',
			'locked',
			'locked'
		]);
		const done = progressOf(await measured(), { connected: true });
		expect(done.steps[0].done).toBe(true);
	});

	it('asks for a pasted mesh without a printer', async () => {
		const offline = { connected: false, offline: true };
		expect(progressOf(createSession(), offline).next).toBe('paste your bed mesh in step 1.');
		const planned: SessionState = {
			...(await measured()),
			fitted: null,
			planned: [piece(1, 0, 0)],
			// Says nothing of strips, so that the hand-made ones do not make the plan outdated.
			planSummary: { ...(await measured()).planSummary!, basis: undefined, stuck: [] }
		};
		expect(progressOf(planned, offline).current).toBe(3);
		const taped = { ...planned, planned: [], placed: [{ ...piece(1, 0, 0), pending: true }] };
		expect(progressOf(taped, offline).next).toBe(
			'put the sheet back, probe a new mesh and paste it in step 1.'
		);
	});
});

describe('printer texts', () => {
	it('gives button reasons', async () => {
		const { context, printer } = createHarness();
		expect(commandBlockers(context).grid).toBe('');
		await measureGrid(context);
		printer.disconnect();
		expect(commandBlockers(context).readScrews).toBe('not connected');
	});

	it('blocks every printer command in a copy that cannot reach a printer', async () => {
		const { context } = createHarness(new MemoryStorage(), { printerControl: false });
		const printerOnly = [
			'home',
			'park',
			'idleLong',
			'idleEnd',
			'grid',
			'mesh',
			'edgeGo',
			'readScrews'
		] as const;
		const blockers = commandBlockers(context);
		for (const command of printerOnly) expect(blockers[command]).toBe(NO_PRINTER);
		expect(blockers.meshFile).toBe('');
		expect(blockers.session).toBe('');
		await expect(measureGrid(context)).rejects.toThrow('Needs the app running');
		const tracker = progressOf(context.store.state, printerReadiness(context));
		expect(tracker.next).toBe('paste your bed mesh in step 1.');
		expect(tracker.emptyMap).toBe('Paste your bed mesh in step 1');
	});

	it('joins the reasons of a button group', () => {
		expect(unavailableText([['A', '']])).toBe('');
		expect(
			unavailableText([
				['A', 'busy'],
				['B', 'busy']
			])
		).toBe('Unavailable: busy');
		expect(
			unavailableText([
				['A', 'x'],
				['B', 'y']
			])
		).toBe('A: x · B: y');
	});

	it('summarises the printer and warns about a hot bed', () => {
		expect(printerSummary('connecting', {}).badge).toBe('connecting…');
		const hot = printerSummary('connected', {
			klippyState: 'ready',
			bedTemperature: 60,
			bedTarget: 60
		});
		expect(hot.badge).toBe('connected: ready · homed none · bed 60 → 60 °C');
		expect(hot.heatWarning).toContain('below 40');
		const warning = (bedTemperature: number) =>
			printerSummary('connected', { klippyState: 'ready', bedTemperature }).heatWarning;
		expect(warning(40)).toBe('');
		expect(warning(41)).not.toBe('');
	});
});

describe('screw rows', () => {
	it('become screws only when every row is usable', () => {
		const rows = withNewRow(toRows([{ name: 'Screw 2', x: 1, y: 2 }]));
		expect(rows[1].name).toBe('Screw 3');
		expect(toScrews(rows)).toBeNull();
		expect(toScrews([{ name: ' a ', x: '1', y: '2' }])).toEqual([{ name: 'a', x: 1, y: 2 }]);
	});

	it('flags probed positions at the edge of reach', () => {
		const reach = { x0: 0, x1: 100, y0: 0, y1: 100 };
		expect(needsRulerCheck({ name: 'a', x: '3', y: '50', probed: true }, reach)).toBe(true);
		expect(needsRulerCheck({ name: 'a', x: '3', y: '50' }, reach)).toBe(false);
	});

	it.each([
		['the far side', '97', '50', true],
		['the front', '50', '3', true],
		['the back', '50', '97', true],
		['no edge', '50', '50', false]
	])('near %s asks for a ruler check: %s, %s', (_, x, y, asked) => {
		const reach = { x0: 0, x1: 100, y0: 0, y1: 100 };
		expect(needsRulerCheck({ name: 'a', x, y, probed: true }, reach)).toBe(asked);
	});
});

describe('guide labels', () => {
	const size = { width: 20, height: 10 };
	const place = (taken: { left: number; top: number; width: number; height: number }[]) =>
		placeGuideLabel([0, 50], [200, 50], size, taken);

	it('sit in the middle of the line when it is free', () => {
		expect(place([])).toEqual({ left: 90, top: 45, ...size });
	});

	it('slide along the line past a strip number', () => {
		const number = { left: 85, top: 40, width: 30, height: 22 };
		const box = place([number])!;
		expect(box.top).toBe(45);
		expect(box.left >= 115 || box.left + box.width <= 85).toBe(true);
	});

	it('are left out when the whole line is covered', () => {
		expect(place([{ left: -50, top: 40, width: 300, height: 22 }])).toBeNull();
	});
});

describe('stacking notes', () => {
	it('names what is below and what comes later', () => {
		expect(stackingNotes(groups.planned[0], groups).map(noteText)).toEqual([
			'sticks on top of ✓1',
			'3 goes on top later'
		]);
	});
});

describe('arrow keys', () => {
	const press = (key: string, editable = false, ctrlKey = false) => ({
		key,
		ctrlKey,
		altKey: false,
		metaKey: false,
		shiftKey: false,
		target: { closest: () => (editable ? {} : null) }
	});

	it('step from anywhere except form fields and shortcuts', () => {
		const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'a'];
		expect(keys.map((key) => stepDirection(press(key)))).toEqual([1, 1, -1, -1, undefined]);
		expect(stepDirection(press('ArrowRight', true))).toBeUndefined();
		expect(stepDirection(press('ArrowRight', false, true))).toBeUndefined();
	});
});

describe('what a tape saving changed', () => {
	it('counts the pieces, also for the lengthwise cuts, and ignores other changes', async () => {
		const { context } = createHarness();
		await measureGrid(context);
		await context.planning.settled();
		const figures = () => planFigures(context.store.state);
		const change = async (patch: Parameters<typeof updateSettings>[1]) => {
			const before = figures();
			updateSettings(context, patch);
			await context.planning.settled();
			return planChange(before, figures());
		};
		expect(await change({ pieceCost: 5 })).toMatch(/\d+ fewer pieces?/);
		expect(await change({ pieceCost: 0 })).toMatch(/\d+ more pieces?/);
		expect(await change({ allowHalfWidth: false })).toContain('Compared with the plan before');
		expect(await change({ pieceCost: 5, maxLayers: 1 })).toBe('');
	});
});

describe('how a strip looks', () => {
	const at = (id: number, x0: number) => ({ id, number: id, x0, x1: x0 + 48, y0: 0, y1: 100 });
	const { placed, planned } = groupStrips(
		[{ ...at(1, 0), pending: false }],
		[at(2, 50), at(3, 100), { ...at(4, 100), number: 3 }]
	);
	const [stuck, next, later] = [placed[0], planned[0], planned[1]];
	const idle = { selected: null, hovered: null, next: next.key };
	const look = (group: StripGroup, state = {}) => stripLook(group, { ...idle, ...state });

	it('writes the number, and the layers of a stack', () => {
		expect([stuck, next, later].map((group) => look(group).text)).toEqual(['✓1', '2', '3 ×2']);
	});

	it('makes the next strip stand out by its fill and a heavy edge', () => {
		expect(look(next).fill).toBeGreaterThan(look(later).fill);
		expect(look(next).marked).toBe(true);
		expect(look(later).marked).toBe(false);
	});

	it('tells placed, planned and next apart without colour', () => {
		const shapes = [stuck, next, later].map((group) => {
			const { dashed, marked } = look(group);
			return `${dashed} ${marked}`;
		});
		expect(new Set(shapes).size).toBe(3);
		expect(look(stuck, { selected: stuck.key, hovered: stuck.key }).dashed).toBe(true);
	});

	it('fades the others while one is selected, but not the one pointed at', () => {
		const state = { selected: later.key };
		expect(look(later, state)).toMatchObject({ opacity: 1, selected: true });
		expect(look(stuck, state).opacity).toBeLessThan(1);
		expect(look(stuck, state).fill).toBeLessThan(look(stuck).fill);
		expect(look(stuck, { ...state, hovered: stuck.key }).opacity).toBe(1);
		expect(look(stuck).opacity).toBe(1);
	});
});

describe('before measuring', () => {
	const needed = {
		restart: true,
		heat: 'soak',
		temperature: 60,
		soakSeconds: 300,
		held: 0,
		home: true,
		level: 'QUAD_GANTRY_LEVEL'
	} as const;

	it('the question lists every step in the order it happens', () => {
		expect(preparationQuestion(needed, 'probe 81 points')).toMatch(
			/restart.*60 °C.*300 s.*home all.*level.*probe 81 points.*nothing under the nozzle/is
		);
	});

	it('the question asks only for the rest of a soak', () => {
		const question = preparationQuestion({ ...needed, held: 160 }, 'probe 81 points');
		expect(question).toMatch(/60 °C.*soak 140 s more/);
	});

	it('the question leaves out what is done, and says the bed needs no soak', () => {
		const question = preparationQuestion(
			{ ...needed, restart: false, heat: 'soaked', held: 720, home: false, level: '' },
			'probe 81 points'
		);
		expect(question).not.toMatch(/restart|home|level|and soak/i);
		expect(question).toMatch(/has been at 60 °C for 12 min/);
	});

	it.each([
		[{ klippyState: 'shutdown' }, ''],
		[{ homedAxes: '' }, ''],
		[{ klippyState: 'disconnected' }, /start its service/],
		[{ klippyState: 'shutdown', printState: 'paused' }, /print is active/]
	])('Measure grid with %o', (status, reason) => {
		const { context, printer } = createHarness();
		printer.update(status);
		const why = commandBlockers(context).grid;
		if (reason) expect(why).toMatch(reason);
		else expect(why).toBe('');
	});
});

describe('why a command cannot run', () => {
	const notReady = 'Klipper not ready: ADC out of range';
	const stopped = { klippyMessage: 'ADC out of range' };

	it.each([
		['ready', {}, false, '', ''],
		['busy', {}, true, 'busy', 'busy'],
		['printing', { printState: 'printing' }, false, 'a print is active', 'a print is active'],
		['paused', { printState: 'paused' }, true, 'a print is active', 'a print is active'],
		['disconnected', { klippyState: 'disconnected' }, false, KLIPPER_DOWN, KLIPPER_DOWN],
		['disconnected, busy', { klippyState: 'disconnected' }, true, 'busy', 'busy'],
		['starting', { klippyState: 'startup', ...stopped }, false, notReady, notReady],
		['shut down', { klippyState: 'shutdown', ...stopped }, false, notReady, ''],
		['shut down, busy', { klippyState: 'shutdown', ...stopped }, true, notReady, 'busy'],
		[
			'shut down, printing and busy',
			{ klippyState: 'shutdown', printState: 'printing', ...stopped },
			true,
			notReady,
			'a print is active'
		],
		['in error', { klippyState: 'error', ...stopped }, false, notReady, ''],
		['in error, busy', { klippyState: 'error', ...stopped }, true, notReady, 'busy'],
		[
			'in error, printing',
			{ klippyState: 'error', printState: 'printing', ...stopped },
			false,
			notReady,
			'a print is active'
		]
	])('Klipper %s', (_, status, busy, home, grid) => {
		const { context, printer } = createHarness();
		printer.update(status);
		if (busy) void context.activity.run(() => new Promise(() => {}));
		expect(commandBlockers(context)).toMatchObject({ home, grid });
	});

	it('says when there is no connection', () => {
		const { context, printer } = createHarness();
		printer.disconnect();
		expect(commandBlockers(context)).toMatchObject({
			home: 'not connected',
			grid: 'not connected'
		});
	});
});

describe('a mesh Klipper has', () => {
	const reach = { x0: 0, x1: 200, y0: 0, y1: 200 };
	const mesh = {
		name: 'default',
		saved: 'default',
		loaded: false,
		columns: 7,
		rows: 5,
		area: { x0: 10, x1: 190, y0: 10, y1: 190 }
	};

	it('is described by name, points and area, and a saved one may be old', () => {
		const text = meshDescription(mesh);
		expect(text).toMatch(/saved.*“default”.*7×5.*10.*190.*may be old/is);
		expect(meshDescription({ ...mesh, loaded: true, saved: undefined })).not.toMatch(
			/saved|may be old/i
		);
	});

	// 200 × 200 mm can be probed; the warning starts under 60 % of that area.
	it.each([
		[{ x0: 10, x1: 190, y0: 10, y1: 190 }, false],
		[{ x0: 0, x1: 200, y0: 0, y1: 122 }, false],
		[{ x0: 0, x1: 200, y0: 0, y1: 118 }, true],
		[{ x0: 60, x1: 120, y0: 60, y1: 120 }, true]
	])('over %o warns that it looks adaptive: %s', (area, warns) => {
		expect(coverageWarning({ ...mesh, area }, reach) !== '').toBe(warns);
	});
});

describe('after Stop', () => {
	it('speaks of the current point only while probing', () => {
		expect(stoppingText('Grid: 3/144, about 6 min left')).toMatch(/after the current point/);
		for (const step of [
			'Restarting firmware…',
			'Heating bed to 60 °C',
			'Homing…',
			'Levelling the gantry…',
			'Probing Klipper’s mesh…'
		]) {
			expect(stoppingText(step)).not.toMatch(/point/);
			expect(stoppingText(step)).toMatch(/stopping/i);
		}
	});

	it('says a running move is only halted by EMERGENCY STOP', () => {
		expect(stoppingText('Homing…')).toMatch(/EMERGENCY STOP/);
	});
});

describe('the time estimate', () => {
	it.each([
		[0, /heating and 300 s soak/],
		[160, /heating and 140 s soak/],
		[900, /bed already soaked/]
	])('with the bed %i s at temperature', (held, says) => {
		expect(gridEstimate(81, { temperature: 60, soakSeconds: 300, held })).toMatch(says);
	});
});
