/** @module Keeping the fitted model and the plan consistent with the recorded pieces and rounds. */
import { fitTapeModel, type FitPrior, type FittedModel } from '../fit.ts';
import { formatHeight } from '../format.ts';
import { flatness, planeResidual } from '../plane.ts';
import { planStrips, type Plan, type PlanOptions } from '../planner.ts';
import { predictedRise } from '../tape-model.ts';
import { numberStrips } from './numbering.ts';
import {
	effectiveHeights,
	hasMeasurement,
	piecesById,
	planeFreedomOf,
	tapeModelOf,
	type PlanSummary,
	type Round,
	type SessionState,
	type Transition
} from './state.ts';
import type { Settings } from '../settings.ts';
import type { Point, Rect } from '../types.ts';

/** A weak prior steadies noisy measurements without treating the entered figures as limits. */
const HEIGHT_SPREAD = 1;
const BRIDGING_SPREAD = 0.7;
const MAX_STRIPS_PER_PLAN = 25;

/** Every setting {@link planRequest} reads. */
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

/**
 * @param settings - Settings in force.
 * @returns Those of them that a plan made now would use.
 */
export const planInputs = (settings: Settings): Partial<Settings> =>
	Object.fromEntries(PLAN_SETTINGS.map((key) => [key, settings[key]]));

/**
 * @param state - Session.
 * @returns Whether a setting the plan was made with has changed since.
 */
export function planStale({ planSummary, settings }: SessionState): boolean {
	return !!planSummary && PLAN_SETTINGS.some((key) => planSummary.inputs[key] !== settings[key]);
}

/**
 * @param state - Session.
 * @returns What a plan assumes besides settings and measurement: the tape model and every strip,
 * stuck on or not. Sticking a planned strip on, or taking the mark back, changes none of it.
 */
export function planBasis(state: SessionState): string {
	const { height, bridgingLength } = tapeModelOf(state);
	const strips = [...state.placed, ...state.planned]
		.sort((a, b) => a.id - b.id)
		.map(({ id, x0, x1, y0, y1 }) => [id, x0, x1, y0, y1]);
	return JSON.stringify([height, bridgingLength, strips]);
}

/**
 * @param state - Session.
 * @returns Whether a strip the plan counted as on the bed is back among the planned ones.
 */
export const stripsReturned = ({ planSummary, planned }: SessionState): boolean =>
	!!planSummary?.stuck?.some((id) => planned.some((piece) => piece.id === id));

/**
 * @param state - Session.
 * @returns Whether to plan: there is a measurement without a plan, or a new plan could differ from
 * the one there is.
 */
export function planDue(state: SessionState): boolean {
	if (!hasMeasurement(state)) return false;
	const { planSummary } = state;
	if (!planSummary) return true;
	const { basis } = planSummary;
	return (
		planStale(state) || stripsReturned(state) || (basis !== undefined && basis !== planBasis(state))
	);
}

/** A fit and whether it is believable. */
export interface JudgedFit {
	model: FittedModel;
	accepted: boolean;
}

/** The fit of each round on its own, which many views ask for on every change. */
const judgedAlone = new WeakMap<Round, { key: string; fit: JudgedFit }>();

const completeRound = (state: SessionState, round: Round) =>
	round.addedIds.every((id) => state.placed.some((piece) => piece.id === id));

function judgeAlone(state: SessionState, round: Round): JudgedFit {
	const { tapeHeight, bridgingLength, probeNoise } = state.settings;
	const key = JSON.stringify([
		tapeHeight,
		bridgingLength,
		probeNoise,
		piecesById(state, round.addedIds)
	]);
	const known = judgedAlone.get(round);
	if (known?.key === key) return known.fit;
	const fit = judge(state, [round]);
	judgedAlone.set(round, { key, fit });
	return fit;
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
	const total = rounds.reduce((sum, round) => {
		const residual = planeResidual(round.points, round.rise, 'offset-and-tilt');
		return sum + residual.reduce((s, value) => s + value * value, 0);
	}, 0);
	const error = model.rms ** 2 * model.sampleCount;
	return {
		model,
		accepted:
			rounds.every(
				(round) => new Set(round.points.map((point) => JSON.stringify(point))).size >= 6
			) &&
			model.height >= 0.005 &&
			model.height <= 1 &&
			total >
				Math.max(1e-12, 2 * state.settings.probeNoise ** 2 * Math.sqrt(2 * model.sampleCount)) &&
			error <= 0.3 * total
	};
}

/**
 * @param state - Session.
 * @returns Each round fitted on its own. A round that is not believable alone is left out of the
 * model, so that one bad measurement cannot spoil the good ones.
 */
export const judgeRounds = (state: SessionState): JudgedFit[] =>
	state.rounds.map((round) => {
		const fit = judgeAlone(state, round);
		return round.retired || !completeRound(state, round) ? { ...fit, accepted: false } : fit;
	});

const sameNumbers = (a: readonly number[], b: readonly number[]) =>
	a.length === b.length && a.every((value, i) => value === b[i]);

/** Whether the last two whole-bed measurements are one and the same mesh. */
const repeated = ({ measurements }: SessionState) =>
	measurements.length > 1 &&
	sameNumbers(measurements.at(-1)!.heights, measurements.at(-2)!.heights);

/** The uniquely identifiable baseline for a comparison, including after incompatible meshes. */
export function retryBaseline({ measurements }: SessionState, round: Round) {
	const candidates = new Map<string, SessionState['measurements'][number]>();
	for (let j = 1; j < measurements.length; j++) {
		if (round.after !== undefined && j !== round.after) continue;
		const after = measurements[j];
		for (let i = j - 1; i >= 0; i--) {
			const before = measurements[i];
			if (round.baseline !== undefined && i !== round.baseline) continue;
			if (
				before.bedTemperature === after.bedTemperature &&
				before.points.length === round.points.length &&
				after.points.length === round.points.length &&
				before.points.every(
					(point, i) =>
						point[0] === round.points[i][0] &&
						point[1] === round.points[i][1] &&
						after.points[i][0] === point[0] &&
						after.points[i][1] === point[1]
				) &&
				sameNumbers(
					after.heights.map((height, i) => height - before.heights[i]),
					round.rise
				)
			)
				candidates.set(
					JSON.stringify([before.points, before.heights, before.bedTemperature]),
					before
				);
		}
	}
	return candidates.size === 1 ? (candidates.values().next().value ?? null) : null;
}

/**
 * @param state - Session.
 * @returns The fit of the latest round if it was not believed and the bed has not been measured
 * since, else `null`.
 */
export function owedMeasurement(state: SessionState): FittedModel | null {
	const round = state.rounds.at(-1);
	if (!round || round.retired || !completeRound(state, round)) return null;
	const { model, accepted } = judgeAlone(state, round);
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
	const same = repeated(state);
	if (!retryBaseline(state, state.rounds.at(-1)!))
		return {
			action: 'Last measurement not used: its original baseline cannot be identified safely.',
			reason:
				'The baseline is ambiguous or missing. Export your session for safekeeping, then check the measurement history and tape before starting a new baseline; the app cannot retry this comparison automatically.'
		};
	return {
		action:
			'Last measurement not used: ' +
			`${same ? 'it is the same mesh as before' : 'it doesn’t fit your tape'}. ` +
			'Seat the sheet, heat the bed as before and measure again before adding tape.',
		reason: same
			? 'Probe a new mesh: pasting the old one again does not count.'
			: 'The measured change does not match the recorded tape closely enough; bed movement or probe noise may be responsible.'
	};
}

/**
 * Fits the tape model to the believable rounds. If none are usable, or their combined fit is not
 * believable, the entered figures apply.
 *
 * @param state - Session.
 * @returns The session with the new model.
 */
// shortcut: runs on the page; about 0.6 s for a 50×50 grid with four rounds, so move it to the planner's worker if such grids are used.
export function refit(state: SessionState): Transition {
	if (!state.rounds.length) return { state, notices: [] };
	state = { ...state, savedFitted: state.savedFitted ?? state.fitted };
	const judged = judgeRounds(state);
	const usable = state.rounds.filter((_, i) => judged[i].accepted);
	const notices: string[] = [];
	const rejection = rejectionOf(state);
	if (rejection) notices.push([rejection.action, rejection.reason].join(' '));
	if (!usable.length) return { state: { ...state, fitted: null }, notices };
	const { model, accepted } = judge(state, usable);
	if (!accepted) {
		return {
			state: { ...state, fitted: null },
			notices: [...notices, 'combined fit rejected; using starting guesses']
		};
	}
	return {
		state: { ...state, fitted: model, savedFitted: null },
		notices: [
			...notices,
			`fit: h=${formatHeight(model.height)} mm, ℓ=${model.bridgingLength} mm, residual ${formatHeight(model.rms)} mm over ${model.sampleCount} points`
		]
	};
}

/** The arguments of `planStrips`, all of them cloneable. */
export interface PlanRequest {
	points: Point[];
	heights: number[];
	existing: Rect[];
	options: PlanOptions;
}

/**
 * @param request - From {@link planRequest}.
 * @returns What `planStrips` makes of it.
 */
export const planOf = ({ points, heights, existing, options }: PlanRequest): Plan =>
	planStrips(points, heights, existing, options);

/**
 * @param state - Session.
 * @returns What to plan from, or `null` without a measurement.
 */
export function planRequest(state: SessionState): PlanRequest | null {
	const latest = state.measurements.at(-1);
	const heights = effectiveHeights(state);
	if (!latest || !heights) return null;
	const { settings } = state;
	const model = tapeModelOf(state);
	const { x0, x1, y0, y1 } = latest;
	return {
		points: latest.points,
		heights,
		existing: state.placed.map(({ x0, x1, y0, y1 }) => ({ x0, x1, y0, y1 })),
		options: {
			...model,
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
			region: { x0, x1, y0, y1 }
		}
	};
}

/**
 * @param state - Session that {@link planRequest} was made from.
 * @param plan - What `planStrips` made of the request.
 * @returns The session with the planned pieces replaced by the new ones.
 */
export function applyPlan(state: SessionState, plan: Plan): SessionState {
	const planned = numberStrips(
		plan.strips.map((strip, i) => ({ ...strip, id: state.nextId + i })),
		Math.max(0, ...state.placed.map((piece) => piece.number))
	);
	const next = { ...state, planned, nextId: state.nextId + planned.length };
	const planSummary: PlanSummary = {
		before: plan.before,
		after: plan.after,
		residual: Array.from(plan.residual),
		candidateCount: plan.candidateCount,
		inputs: planInputs(state.settings),
		basis: planBasis(next),
		stuck: state.placed.map((piece) => piece.id)
	};
	return { ...next, planSummary };
}

/**
 * For a file that has planned strips but no figures about them: they are its plan and stay.
 *
 * @param state - Session with a measurement and planned strips.
 * @returns The session with the figures of those strips.
 */
export function summarisePlan(state: SessionState): SessionState {
	const { points } = state.measurements.at(-1)!;
	const heights = effectiveHeights(state)!;
	const model = tapeModelOf(state);
	const residualOf = (some: number[]) =>
		planeResidual(points, some, planeFreedomOf(state.settings));
	const residual = residualOf(
		heights.map((height, i) => height + predictedRise(state.planned, points[i], model))
	);
	const planSummary: PlanSummary = {
		before: flatness(residualOf(heights)),
		after: flatness(residual),
		residual: Array.from(residual),
		candidateCount: 0,
		inputs: planInputs(state.settings),
		basis: planBasis(state)
	};
	return { ...state, planSummary };
}

/**
 * Plans here and now; the app plans off the page's thread through its planner port instead.
 *
 * @param state - Session.
 * @returns The session with the new plan; unchanged without a measurement.
 */
export function replan(state: SessionState): SessionState {
	const request = planRequest(state);
	return request ? applyPlan(state, planOf(request)) : state;
}

/**
 * A round's measured rise includes every piece it lists, so incomplete rounds remain history only.
 *
 * @param state - Session.
 * @returns The session refitted without incomplete rounds.
 */
export function preserveStaleRounds(state: SessionState): Transition {
	const ambiguous = (id: number) =>
		state.planned.some((piece) => piece.id === id) ||
		state.placed.filter((piece) => piece.id === id).length > 1;
	const rounds = state.rounds.map((round) =>
		round.addedIds.some(ambiguous) ? { ...round, retired: true } : round
	);
	const retired = rounds.filter((round, i) => round.retired && !state.rounds[i].retired).length;
	state = { ...state, rounds };
	const incomplete = state.rounds.filter((round) => !completeRound(state, round)).length;
	if (!incomplete && !retired) return { state, notices: [] };
	const refitted = refit(state);
	return {
		state: refitted.state,
		notices: [
			...(incomplete
				? [`${incomplete} incomplete fit round(s) retained as history, not fitted`]
				: []),
			...(retired ? [`${retired} ambiguous fit round(s) retired and retained as history`] : []),
			...refitted.notices
		]
	};
}
