import { describe, expect, it } from 'vitest';
import { latticeGrid } from '../../domain/sampling.ts';
import { createSession, type Measurement, type SessionState } from '../../domain/session/state.ts';
import { comparisonAdvice } from './reports.ts';
import { progressOf } from './steps.ts';

const grid = latticeGrid({ x0: 0, x1: 200, y0: 0, y1: 200 }, 3, 3);
const klipper = latticeGrid({ x0: 10, x1: 190, y0: 10, y1: 190 }, 3, 3);
const measured = (where: typeof grid, source?: string): Measurement => ({
	...where,
	takenAt: 0,
	bedTemperature: 60,
	heights: where.points.map((_, i) => i / 100),
	source
});
const tape = { id: 1, number: 1, x0: 0, x1: 100, y0: 0, y1: 48, pending: true };
const taped = (last: Measurement, pending = true): SessionState => ({
	...createSession(),
	measurements: [last],
	placed: [{ ...tape, pending }]
});
const connected = { grid: grid.points, klipper: true };

describe('a measurement that could not be compared with the last one', () => {
	it('is warned about before Measure grid, naming Klipper’s mesh', () => {
		const advice = comparisonAdvice(taped(measured(klipper, 'mesh default')), connected);
		expect(advice.by).toBe('klipper');
		expect(advice.grid).toContain('Have Klipper probe a new mesh');
	});

	it('points to pasting where Klipper cannot probe a mesh', () => {
		const state = taped(measured(klipper, 'mesh default'));
		const advice = comparisonAdvice(state, { ...connected, klipper: false });
		expect(advice.by).toBe('paste');
		expect(advice.grid).toMatch(/paste/i);
	});

	it('says which grid to set again after the grid settings changed', () => {
		const advice = comparisonAdvice(taped(measured(klipper)), connected);
		expect(advice.by).toBe('gridSettings');
		expect(advice.grid).toMatch(/Grid settings.*3×3.*X 10 to 190/);
	});

	it('is not warned about when the points match', () => {
		const advice = comparisonAdvice(taped(measured(grid)), connected);
		expect(advice).toMatchObject({ by: 'grid', grid: '' });
	});

	it('is not warned about when no tape is waiting to be measured', () => {
		const state = taped(measured(klipper, 'mesh default'), false);
		expect(comparisonAdvice(state, connected)).toMatchObject({ grid: '', klipper: '' });
	});

	it('is not claimed while the grid is unknown, without a connection', () => {
		const state = taped(measured(klipper, 'mesh default'));
		expect(comparisonAdvice(state, { klipper: false }).grid).toBe('');
	});

	it('is warned about before a Klipper mesh when the last measurement was this grid', () => {
		expect(comparisonAdvice(taped(measured(grid)), connected).klipper).toContain('Measure grid');
		const mesh = taped(measured(klipper, 'mesh default'));
		expect(comparisonAdvice(mesh, connected).klipper).toBe('');
	});

	it('is warned about for an owed retry, against the baseline of that comparison', () => {
		const before = measured(klipper, 'mesh default');
		const after = measured(klipper, 'mesh default');
		const state: SessionState = {
			...taped(before, false),
			measurements: [before, after, measured(grid)],
			rounds: [
				{
					kind: 'mesh',
					points: klipper.points,
					rise: klipper.points.map(() => 0),
					addedIds: [1],
					baseline: 0,
					after: 1
				}
			]
		};
		expect(comparisonAdvice(state, connected).by).toBe('klipper');
	});

	const owed = (pending: boolean, retired = false, baseline = true): SessionState => ({
		...taped(measured(grid), pending),
		measurements: [
			measured(klipper, 'mesh default'),
			measured(klipper, 'mesh default'),
			measured(grid)
		],
		rounds: [
			{
				kind: 'mesh',
				points: klipper.points,
				rise: klipper.points.map(() => (baseline ? 0 : 1)),
				addedIds: [1],
				retired
			}
		]
	});

	it('goes by the latest measurement once new tape is stuck, even with a retry owed', () => {
		expect(comparisonAdvice(owed(true), connected)).toMatchObject({ by: 'grid', grid: '' });
		expect(comparisonAdvice(owed(true), connected).klipper).toContain('Measure grid');
	});

	it.each([
		['superseded', owed(false, true)],
		['of unknown baseline', owed(false, false, false)]
	])('is not warned about for a comparison %s', (_, state) => {
		expect(comparisonAdvice(state, connected)).toEqual({ by: 'grid', grid: '', klipper: '' });
	});
});

describe('the next step after a Klipper mesh', () => {
	const state: SessionState = {
		...taped(measured(klipper, 'mesh default')),
		planSummary: {
			before: { rms: 0, pv: 0 },
			after: { rms: 0, pv: 0 },
			residual: [],
			candidateCount: 0,
			inputs: createSession().settings
		}
	};
	const next = (probing: object) => progressOf(state, { connected: true, ...probing }).next;

	it('leads to the Klipper action', () => {
		expect(next(connected)).toContain('Have Klipper probe a new mesh');
		expect(next(connected)).not.toContain('Measure grid');
	});

	it('still asks for a pasted mesh where Klipper cannot probe one', () => {
		expect(next({ ...connected, klipper: false })).toContain('paste or import');
	});

	it('asks to measure the grid again when the grid probes the same points', () => {
		expect(next({ ...connected, grid: klipper.points })).toMatch(/Measure grid in step 1 again\.$/);
	});
});

describe('the next step for an owed retry', () => {
	it('goes by the baseline of the comparison, not by the latest measurement', () => {
		const state: SessionState = {
			...taped(measured(grid), false),
			measurements: [measured(grid), measured(grid), measured(klipper, 'mesh default')],
			planSummary: {
				before: { rms: 0, pv: 0 },
				after: { rms: 0, pv: 0 },
				residual: [],
				candidateCount: 0,
				inputs: createSession().settings
			},
			rounds: [
				{
					kind: 'grid',
					points: grid.points,
					rise: grid.points.map(() => 0),
					addedIds: [1],
					baseline: 0,
					after: 1
				}
			]
		};
		expect(progressOf(state, { connected: true, ...connected }).next).toContain('Measure grid');
	});
});

it('leads to Measure grid where an earlier mesh has the very points of the grid', () => {
	const state = taped(measured(grid, 'mesh default'));
	expect(comparisonAdvice(state, connected)).toMatchObject({ by: 'grid', grid: '' });
});
