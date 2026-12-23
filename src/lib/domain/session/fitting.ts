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

/**
 * @param state - Session.
 * @param measured - The rejected fit of one round.
 * @returns What was measured, what was expected and what to do.
 */
export function rejectionText({ settings }: SessionState, measured: FittedModel): string {
	const { height, bridgingLength } = fitLimits(settings);
	return (
		`It says one layer raises the bed ${formatHeight(measured.height)} mm (ℓ ${measured.bridgingLength} mm), ` +
		`expected ${height.map(formatHeight).join(' to ')} mm and ${bridgingLength.join(' to ')} mm. ` +
		'Seat the sheet, heat the bed as before and measure the whole bed again before sticking more tape. ' +
		'If the next tape says the same, change the starting guesses in step 2.'
	);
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
	const latest = judged.at(-1)!;
	if (!latest.accepted)
		notices.push(`Last comparison not used for the fit. ${rejectionText(state, latest.model)}`);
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
