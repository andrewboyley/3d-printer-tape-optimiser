/** @module Keeping the fitted model and the plan consistent with the recorded pieces and rounds. */
import { fitTapeModel, type FitPrior, type FittedModel } from '../fit.ts';
import { formatHeight } from '../format.ts';
import { planStrips } from '../planner.ts';
import { numberStrips } from './numbering.ts';
import {
	effectiveHeights,
	hasMeasurement,
	lineScanOpen,
	piecesById,
	planeFreedomOf,
	tapeModelOf,
	type Round,
	type SessionState,
	type Transition
} from './state.ts';
import type { Settings } from '../settings.ts';
import type { TapeModel } from '../types.ts';

/**
 * How far a fit may be from the entered tape figures, as multiples of them, and how strongly it is
 * pulled towards them. Chosen by simulation: docs/research/fit-limits.md.
 */
const HEIGHT_LIMITS = [0.5, 1.6] as const;
const BRIDGING_LIMITS = [0.5, 2] as const;
const HEIGHT_SPREAD = 0.25;
const BRIDGING_SPREAD = 0.3;
const MAX_STRIPS_PER_PLAN = 25;

/** Every setting {@link replan} reads. */
const PLAN_SETTINGS = [
	'tapeWidth',
	'tapeHeight',
	'bridgingLength',
	'bedWidth',
	'bedDepth',
	'maxLayers',
	'tapeCost',
	'pieceCost',
	'allowHalfWidth',
	'allowTilt',
	'placementStep',
	'probeNoise'
] as const satisfies readonly (keyof Settings)[];

const planInputs = (settings: Settings): Partial<Settings> =>
	Object.fromEntries(PLAN_SETTINGS.map((key) => [key, settings[key]]));

/**
 * @param state - Session.
 * @returns Whether a setting the plan was made with has changed since. A plan from a file that does
 * not say what it was made with counts as current.
 */
export function planStale({ planSummary, settings }: SessionState): boolean {
	const made = planSummary?.inputs;
	if (!made) return false;
	return PLAN_SETTINGS.some((key) => key in made && made[key] !== settings[key]);
}

/**
 * @param state - Session.
 * @returns Whether to plan again unasked: the plan is stale and nothing on the bed depends on it.
 */
export const replanDue = (state: SessionState): boolean =>
	planStale(state) && hasMeasurement(state) && !state.placed.length && !lineScanOpen(state);

/**
 * Call before changing settings, so that a plan from an older file can tell it is stale afterwards.
 *
 * @param state - Session.
 * @returns The session with the plan's settings recorded.
 */
export function recordPlanInputs(state: SessionState): SessionState {
	const { planSummary, settings } = state;
	if (!planSummary || planSummary.inputs) return state;
	return { ...state, planSummary: { ...planSummary, inputs: planInputs(settings) } };
}

/**
 * @param settings - Holds the entered tape figures.
 * @returns The lowest and highest h and ℓ a measurement is believed to show.
 */
export const fitLimits = ({ tapeHeight, bridgingLength }: Settings) => ({
	height: HEIGHT_LIMITS.map((factor) => factor * tapeHeight),
	bridgingLength: BRIDGING_LIMITS.map((factor) => factor * bridgingLength)
});

/** A fit and whether it is believable. */
export interface JudgedFit {
	model: FittedModel;
	accepted: boolean;
}

function judge(state: SessionState, rounds: readonly Round[]): JudgedFit {
	const { tapeHeight, bridgingLength } = state.settings;
	const prior: FitPrior = {
		height: tapeHeight,
		bridgingLength,
		heightSpread: HEIGHT_SPREAD,
		lengthSpread: BRIDGING_SPREAD
	};
	const model = fitTapeModel(
		rounds.map((round) => ({
			points: round.points,
			rise: round.rise,
			added: piecesById(state, round.addedIds)
		})),
		undefined,
		prior
	)!;
	return { model, accepted: withinLimits(model, state.settings) };
}

/**
 * @param model - A tape model.
 * @param settings - Holds the entered tape figures.
 * @returns Whether it is close enough to them to be believed.
 */
export function withinLimits({ height, bridgingLength }: TapeModel, settings: Settings): boolean {
	const limits = fitLimits(settings);
	const within = (value: number, [low, high]: number[]) => value >= low && value <= high;
	return within(height, limits.height) && within(bridgingLength, limits.bridgingLength);
}

/**
 * @param state - Session.
 * @returns Each round fitted on its own. A round that is not believable alone is left out of the
 * model, so that one bad measurement cannot spoil the good ones.
 */
export const judgeRounds = (state: SessionState): JudgedFit[] =>
	state.rounds.map((round) => judge(state, [round]));

const sameNumbers = (a: readonly number[], b: readonly number[]) =>
	a.length === b.length && a.every((value, i) => value === b[i]);

/** Whether the last two whole-bed measurements are one and the same mesh. */
const repeated = ({ measurements }: SessionState) =>
	measurements.length > 1 &&
	sameNumbers(measurements.at(-1)!.heights, measurements.at(-2)!.heights);

/**
 * Derived, so that nothing has to be stored. A line scan's strips stay pending until the whole bed is
 * measured. A whole-bed round is answered by any later measurement that differs from the one that
 * closed it; the same mesh pasted again does not count.
 */
function measuredSince({ measurements, placed }: SessionState, round: Round): boolean {
	if (round.kind === 'line')
		return !placed.some((piece) => piece.pending && round.addedIds.includes(piece.id));
	for (let i = measurements.length - 1; i > 0; i--) {
		const [before, after] = [measurements[i - 1].heights, measurements[i].heights];
		const rise = after.map((height, k) => height - before[k]);
		if (sameNumbers(rise, round.rise)) return false;
		if (!sameNumbers(after, before)) return true;
	}
	return true;
}

/**
 * @param state - Session.
 * @returns The fit of the latest round if it was not believed and the bed has not been measured
 * since, else `null`.
 */
export function owedMeasurement(state: SessionState): FittedModel | null {
	const [previous, round] = [state.rounds.at(-2), state.rounds.at(-1)];
	if (!round || measuredSince(state, round)) return null;
	// A whole-bed comparison of the strip a rejected line scan saw already is the fresh measurement.
	const remeasured =
		previous?.kind === 'line' &&
		round.kind !== 'line' &&
		round.addedIds.every((id) => previous.addedIds.includes(id)) &&
		!judge(state, [previous]).accepted;
	if (remeasured) return null;
	const { model, accepted } = judge(state, [round]);
	return accepted ? null : model;
}

/** What to do about a round that was not believed, and why. */
export interface Rejection {
	action: string;
	reason: string;
}

/**
 * @param state - Session.
 * @returns What to say while {@link owedMeasurement}, else `null`.
 */
export function rejectionOf(state: SessionState): Rejection | null {
	const measured = owedMeasurement(state);
	if (!measured) return null;
	const line = state.rounds.at(-1)!.kind === 'line';
	const same = !line && repeated(state);
	const { height, bridgingLength } = fitLimits(state.settings);
	const [low, high] = height;
	return {
		action:
			`Last ${line ? 'line scan' : 'measurement'} not used: ` +
			`${same ? 'it is the same mesh as before' : 'it doesn’t fit your tape'}. ` +
			'Seat the sheet, heat the bed as before and measure again before adding tape.',
		reason: same
			? 'Probe a new mesh: pasting the old one again does not count.'
			: measured.height < low || measured.height > high
				? `It suggests ${formatHeight(measured.height)} mm per layer; ${height.map(formatHeight).join(' to ')} mm was expected.`
				: `It suggests a spread (ℓ) of ${measured.bridgingLength} mm; ${bridgingLength.join(' to ')} mm was expected.`
	};
}

/** Two rejected heights this close, as a share of the larger, point at the tape and not a slip. */
const SIMILAR = 0.25;

/**
 * @param state - Session.
 * @returns Advice to change the tape figure when the last two rounds were both not believed and agree
 * on another height, else `''`.
 */
export function thicknessHint(state: SessionState): string {
	const [first, second] = state.rounds.slice(-2).map((round) => judge(state, [round]));
	if (!second || first.accepted || second.accepted) return '';
	const [a, b] = [first.model.height, second.model.height];
	const [low, high] = fitLimits(state.settings).height;
	const agree =
		Math.min(a, b) > 0 &&
		((a > high && b > high) || (a < low && b < low)) &&
		Math.abs(a - b) <= SIMILAR * Math.max(a, b);
	return agree
		? `Twice in a row, your tape seems to be about ${formatHeight((a + b) / 2)} mm per layer. If so, change it under Tape settings, Advanced: starting guesses.`
		: '';
}

/**
 * Fits the tape model to the believable rounds. Without any, the entered figures apply; if together
 * they are not believable, the previous model stays while it is.
 *
 * @param state - Session.
 * @returns The session with the new model.
 */
export function refit(state: SessionState): Transition {
	if (!state.rounds.length) return { state, notices: [] };
	const judged = judgeRounds(state);
	const usable = state.rounds.filter((_, i) => judged[i].accepted);
	const notices: string[] = [];
	const rejection = rejectionOf(state);
	if (rejection)
		notices.push(
			[rejection.action, rejection.reason, thicknessHint(state)].filter(Boolean).join(' ')
		);
	if (!usable.length) return { state: { ...state, fitted: null }, notices };
	const { model, accepted } = judge(state, usable);
	if (!accepted) {
		const kept = state.fitted && withinLimits(state.fitted, state.settings) ? state.fitted : null;
		return {
			state: { ...state, fitted: kept },
			notices: [...notices, 'fit rejected; keeping previous parameters']
		};
	}
	return {
		state: { ...state, fitted: model },
		notices: [
			...notices,
			`fit: h=${formatHeight(model.height)} mm, ℓ=${model.bridgingLength} mm, residual ${formatHeight(model.rms)} mm over ${model.sampleCount} points`
		]
	};
}

/**
 * Replaces the planned pieces with a new plan from the latest measurement.
 *
 * @param state - Session.
 * @returns The session with the new plan; unchanged without a measurement.
 */
export function replan(state: SessionState): SessionState {
	const latest = state.measurements.at(-1);
	const heights = effectiveHeights(state);
	if (!latest || !heights) return state;
	const { settings } = state;
	const plan = planStrips(latest.points, heights, state.placed, {
		...tapeModelOf(state),
		rollWidth: settings.tapeWidth,
		bedWidth: settings.bedWidth,
		bedDepth: settings.bedDepth,
		maxLayers: settings.maxLayers,
		freedom: planeFreedomOf(settings),
		step: settings.placementStep,
		maxStrips: MAX_STRIPS_PER_PLAN,
		noise: settings.probeNoise,
		tapeCost: settings.tapeCost,
		pieceCost: settings.pieceCost,
		allowHalfWidth: settings.allowHalfWidth,
		region: latest
	});
	const planned = numberStrips(
		plan.strips.map((strip, i) => ({ ...strip, id: state.nextId + i })),
		Math.max(0, ...state.placed.map((piece) => piece.number))
	);
	return {
		...state,
		planned,
		nextId: state.nextId + planned.length,
		planSummary: {
			before: plan.before,
			after: plan.after,
			residual: Array.from(plan.residual),
			candidateCount: plan.candidateCount,
			inputs: planInputs(settings)
		}
	};
}

/**
 * A round's measured rise includes every piece it lists, so a round (or line scan) that lists a
 * missing piece is dropped whole.
 *
 * @param state - Session.
 * @returns The session without stale rounds, refitted if any were dropped.
 */
export function dropStaleRounds(state: SessionState): Transition {
	const present = new Set(state.placed.map((piece) => piece.id));
	const complete = (ids: readonly number[]) => ids.every((id) => present.has(id));
	const rounds = state.rounds.filter((round) => complete(round.addedIds));
	const addedToLine = state.lineScan?.addedIds;
	const lineScan = addedToLine && !complete(addedToLine) ? null : state.lineScan;
	const dropped = state.rounds.length - rounds.length;
	const cleaned = { ...state, rounds, lineScan };
	if (!dropped) return { state: cleaned, notices: [] };
	const refitted = refit(rounds.length ? cleaned : { ...cleaned, fitted: null });
	return {
		state: refitted.state,
		notices: [`dropped ${dropped} fit round(s) that included removed tape`, ...refitted.notices]
	};
}
