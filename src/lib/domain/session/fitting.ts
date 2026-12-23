/** @module Keeping the fitted model and the plan consistent with the recorded pieces and rounds. */
import { fitTapeModel } from '../fit.ts';
import { formatHeight } from '../format.ts';
import { planStrips, TAPE_COST } from '../planner.ts';
import {
	effectiveHeights,
	piecesById,
	planeFreedomOf,
	tapeModelOf,
	type SessionState,
	type Transition
} from './state.ts';

const MIN_PLAUSIBLE_HEIGHT = 0.005;
const MAX_PLAUSIBLE_HEIGHT = 1;
const MAX_STRIPS_PER_PLAN = 25;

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
		tapeCost: TAPE_COST,
		region: latest
	});
	const planned = plan.strips.map((strip, i) => ({ ...strip, id: state.nextId + i }));
	return {
		...state,
		planned,
		nextId: state.nextId + planned.length,
		planSummary: {
			before: plan.before,
			after: plan.after,
			residual: Array.from(plan.residual),
			candidateCount: plan.candidateCount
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
