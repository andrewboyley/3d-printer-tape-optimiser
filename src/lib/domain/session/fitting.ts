/** @module Keeping the fitted model and the plan consistent with the recorded pieces and rounds. */
import { fitTapeModel } from '../fit.ts';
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
	type SessionState,
	type Transition
} from './state.ts';
import type { Settings } from '../settings.ts';

const MIN_PLAUSIBLE_HEIGHT = 0.005;
const MAX_PLAUSIBLE_HEIGHT = 1;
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
/** Starting guesses, unused once the tape model is fitted. */
const MODEL_GUESSES: readonly (keyof Settings)[] = ['tapeHeight', 'bridgingLength'];

const planInputs = (settings: Settings): Partial<Settings> =>
	Object.fromEntries(PLAN_SETTINGS.map((key) => [key, settings[key]]));

/**
 * @param state - Session.
 * @returns Whether a setting the plan was made with has changed since. A plan from a file that does
 * not say what it was made with counts as current.
 */
export function planStale({ planSummary, settings, fitted }: SessionState): boolean {
	const made = planSummary?.inputs;
	if (!made) return false;
	return PLAN_SETTINGS.some(
		(key) => !(fitted && MODEL_GUESSES.includes(key)) && key in made && made[key] !== settings[key]
	);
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
 * Fits the tape model to all rounds. An implausible height keeps the previous model.
 *
 * @param state - Session.
 * @returns The session with the new model.
 */
export function refit(state: SessionState): Transition {
	if (!state.rounds.length) return { state, notices: [] };
	const model = fitTapeModel(
		state.rounds.map((round) => ({
			points: round.points,
			rise: round.rise,
			added: piecesById(state, round.addedIds)
		}))
	);
	if (model && model.height > MIN_PLAUSIBLE_HEIGHT && model.height < MAX_PLAUSIBLE_HEIGHT)
		return {
			state: { ...state, fitted: model },
			notices: [
				`fit: h=${formatHeight(model.height)} mm, ℓ=${model.bridgingLength} mm, residual ${formatHeight(model.rms)} mm over ${model.sampleCount} points`
			]
		};
	return {
		state,
		notices: [
			`fit rejected (h=${model && formatHeight(model.height)}); keeping previous parameters`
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
