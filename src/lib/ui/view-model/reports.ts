/** @module Figures of the measurement history, the plan, the screw tweak and the fit rounds. */
import { isExampleMesh } from '../../domain/example-mesh.ts';
import { formatHeight } from '../../domain/format.ts';
import { fitPlane, flatness, planeResidual } from '../../domain/plane.ts';
import { judgeRounds, owedMeasurement, retryBaseline } from '../../domain/session/fitting.ts';
import { haveSamePoints } from '../../domain/session/measurements.ts';
import {
	effectiveHeights,
	piecesById,
	planeFreedomOf,
	screwPlan,
	tapeModelOf,
	type SessionState
} from '../../domain/session/state.ts';
import { MIN_SCREWS_FOR_TILT } from '../../domain/screws.ts';
import { predictedRise } from '../../domain/tape-model.ts';
import type { Point } from '../../domain/types.ts';
import { TERMS } from '../hints.ts';

/** Less tilt than this over the measured area, in mm, is not worth a message. */
const TILT_WORTH_SAYING = 0.02;

/** A row of the measurement history, formatted. */
export interface MeasurementRow {
	takenAt: number;
	bedTemperature: number | 'off';
	rms: string;
	peakToValley: string;
	/** RMS of the change against the previous comparable measurement, or `''`. */
	change: string;
}

/**
 * @param state - Session.
 * @returns One row per measurement.
 */
export function measurementRows(state: SessionState): MeasurementRow[] {
	const freedom = planeFreedomOf(state.settings);
	return state.measurements.map((measurement, i) => {
		const { points, heights, takenAt, bedTemperature } = measurement;
		const own = flatness(planeResidual(points, heights, freedom));
		const previous = state.measurements[i - 1];
		let change = '';
		if (previous && haveSamePoints(previous.points, points)) {
			const rise = heights.map((height, k) => height - previous.heights[k]);
			change = formatHeight(flatness(planeResidual(points, rise, freedom)).rms);
		}
		return {
			takenAt,
			bedTemperature: bedTemperature || 'off',
			rms: formatHeight(own.rms),
			peakToValley: formatHeight(own.pv),
			change
		};
	});
}

/** A row of the fit table. */
export interface FitRow {
	kind: string;
	pieces: string;
	measuredRise: string;
	modelRise: string;
	/** Whether the tape model learns from this round. */
	used: boolean;
}

/**
 * @param state - Session.
 * @returns Per round, the measured and the modelled peak-to-valley rise, plane removed.
 */
export function fitRows(state: SessionState): FitRow[] {
	const freedom = planeFreedomOf(state.settings);
	const model = tapeModelOf(state);
	const judged = judgeRounds(state);
	return state.rounds.map(({ kind, points, rise, addedIds }, i) => {
		const pieces = piecesById(state, addedIds);
		const predicted = points.map((point) => predictedRise(pieces, point, model));
		return {
			kind,
			pieces: [...new Set(pieces.map((piece) => `✓${piece.number}`))].join(' '),
			measuredRise: formatHeight(flatness(planeResidual(points, rise, freedom)).pv),
			modelRise: formatHeight(flatness(planeResidual(points, predicted, freedom)).pv),
			used: judged[i].accepted
		};
	});
}

/**
 * @param state - Session.
 * @returns The screw turns the plan assumes, one line each; empty unless tilt may be removed.
 */
export function screwTweaks(state: SessionState): string[] {
	if (!tiltAssumed(state)) return [];
	return (screwPlan(state) ?? []).map(({ name, rise, direction, degrees, reference }) =>
		reference
			? `${name} ★ ${TERMS.leaveScrew}`
			: `${name}: ${rise > 0 ? 'raise' : 'lower'} ${formatHeight(Math.abs(rise))} mm = ${direction} from above, ${degrees}°`
	);
}

/** @returns What the plan on screen assumed, even if the setting has changed since. */
export const tiltAssumed = ({ planSummary, settings }: SessionState): boolean =>
	planSummary?.inputs.allowTilt ?? settings.allowTilt;

/**
 * @param state - Session.
 * @returns How much tilt the plan leaves out, in mm over the measured area, when there are too few
 * screws to say how to turn them; `''` if there is little of it.
 */
export function tiltLeftOut(state: SessionState): string {
	const latest = state.measurements.at(-1);
	const heights = effectiveHeights(state);
	if (!latest || !heights || !state.planSummary) return '';
	if (!tiltAssumed(state) || state.settings.screws.length >= MIN_SCREWS_FOR_TILT) return '';
	const plane = fitPlane(latest.points, heights);
	const { pv } = flatness(latest.points.map(([x, y]) => plane(x, y)));
	return pv < TILT_WORTH_SAYING ? '' : formatHeight(pv);
}

/**
 * @returns Metres of roll the planned pieces use, at the roll width they were planned for;
 * half-width strips count half.
 */
export const tapeMetres = ({ planned, planSummary, settings }: SessionState): number =>
	planned.reduce((sum, s) => sum + (s.x1 - s.x0) * (s.y1 - s.y0), 0) /
	(planSummary?.inputs.tapeWidth ?? settings.tapeWidth) /
	1000;

/** A plan with what it takes to compare it with another. */
export const planFigures = (session: SessionState) => ({
	summary: session.planSummary,
	metres: tapeMetres(session),
	pieces: session.planned.length,
	measurement: session.measurements.at(-1),
	placed: session.placed
});

/** The settings that choose what to save, whose effect is worth telling. */
const SAVING_SETTINGS = ['tapeCost', 'pieceCost', 'allowHalfWidth'];

/**
 * @returns What another tape saving, or allowing lengthwise cuts or not, did to the plan; `''` when
 * the two plans differ in more than that or show the same figures.
 */
export function planChange(
	previous: ReturnType<typeof planFigures> | null,
	next: ReturnType<typeof planFigures>
): string {
	if (!previous?.summary || !next.summary) return '';
	const before = previous.summary.inputs;
	const after = next.summary.inputs;
	const changed = (Object.keys(after) as (keyof typeof after)[]).filter(
		(key) => before[key] !== after[key]
	);
	if (!changed.length || changed.some((key) => !SAVING_SETTINGS.includes(key))) return '';
	if (previous.measurement !== next.measurement || previous.placed !== next.placed) return '';
	const parts: string[] = [];
	const pieces = next.pieces - previous.pieces;
	if (pieces)
		parts.push(
			`${Math.abs(pieces)} ${pieces < 0 ? 'fewer' : 'more'} piece${Math.abs(pieces) > 1 ? 's' : ''}`
		);
	const metres = Number(next.metres.toFixed(1)) - Number(previous.metres.toFixed(1));
	if (Math.abs(metres) > 0.05)
		parts.push(`${Math.abs(metres).toFixed(1)} m ${metres < 0 ? 'less' : 'more'} tape`);
	const rms =
		Number(formatHeight(next.summary.after.rms)) - Number(formatHeight(previous.summary.after.rms));
	if (Math.abs(rms) > 0.0005)
		parts.push(`RMS ${formatHeight(Math.abs(rms))} mm ${rms < 0 ? 'better' : 'worse'}`);
	return parts.length ? `Compared with the plan before: ${parts.join(', ')}.` : '';
}

/**
 * @param state - Session.
 * @param bedTemperature - That of the measurement about to be recorded, if known.
 * @returns What to say before recording it when the tape stuck on since the last one cannot be
 * learned from, or `''`.
 */
export function temperatureWarning(
	{ measurements, placed }: SessionState,
	bedTemperature: number | undefined
): string {
	const last = measurements.at(-1);
	if (bedTemperature === undefined || !last || isExampleMesh(last.heights)) return '';
	if (last.bedTemperature === bedTemperature || !placed.some((piece) => piece.pending)) return '';
	const was =
		last.bedTemperature === 0 && last.source
			? 'is recorded as 0 °C, cold (older versions put that without asking)'
			: `was at ${last.bedTemperature} °C`;
	return `The last measurement ${was}. The two can’t be compared, so the app can’t learn from your new tape.`;
}

/** What the connected printer could probe now; both unknown without a connection. */
export interface Probing {
	/** The points “Measure grid” would probe. */
	grid?: readonly Point[];
	/** Klipper can probe a mesh of its own: there is a `[bed_mesh]` section. */
	klipper?: boolean;
}

/** How to get a measurement comparable with the earlier one, and what to say before another kind. */
export interface Comparison {
	by: 'grid' | 'gridSettings' | 'klipper' | 'paste';
	/** Why “Measure grid” would lose the comparison, or `''`. */
	grid: string;
	/** Why Klipper’s mesh would lose it, or `''` when it may well compare. */
	klipper: string;
}

const LOST = 'so the app couldn’t learn from your tape';

/**
 * @param state - Session.
 * @param probing - What can be probed now.
 * @returns Advice while tape waits to be measured or a retry is owed; else nothing to warn about.
 */
export function comparisonAdvice(state: SessionState, probing: Probing): Comparison {
	const last = state.measurements.at(-1);
	// Only meshes have a source; a grid probed here does not share their points.
	const none: Comparison = { by: last?.source ? 'paste' : 'grid', grid: '', klipper: '' };
	if (!last || isExampleMesh(last.heights)) return none;
	// The same baseline as `recordMeasurement` takes.
	const baseline = state.placed.some((piece) => piece.pending)
		? last
		: owedMeasurement(state)
			? retryBaseline(state, state.rounds.at(-1)!)
			: null;
	if (!baseline) return none;
	const same = probing.grid && haveSamePoints(baseline.points, probing.grid);
	const other = probing.grid && !same;
	const start = `“Measure grid” would probe other points than your earlier measurement, ${LOST}.`;
	if (baseline.source) {
		if (same) return { ...none, by: 'grid' };
		if (!probing.klipper)
			return {
				by: 'paste',
				grid: other ? `${start} Paste or load a mesh with the same points as before instead.` : '',
				klipper: ''
			};
		return {
			by: 'klipper',
			grid: other
				? `${start} Use “Have Klipper probe a new mesh” instead: it compares if Klipper still probes the same points.`
				: '',
			klipper: ''
		};
	}
	const { columns, rows, x0, x1, y0, y1 } = baseline;
	const restore = `set Grid settings back to ${columns}×${rows} points, X ${x0} to ${x1}, Y ${y0} to ${y1} mm`;
	return {
		by: other ? 'gridSettings' : 'grid',
		grid: other ? `${start} First ${restore}.` : '',
		klipper: `Klipper’s mesh is unlikely to have the points of your earlier grid, ${LOST}. Use “Measure grid” instead${other ? `, and ${restore}` : ''}.`
	};
}
