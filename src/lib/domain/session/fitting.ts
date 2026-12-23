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
	openScanStrip,
	piecesById,
	planeFreedomOf,
	tapeModelOf,
	type PlanSummary,
	type Round,
	type SessionState,
	type Transition
} from './state.ts';
import type { Settings } from '../settings.ts';
import type { Point, Rect, TapeModel } from '../types.ts';

/**
 * How far a fit may be from the entered tape figures, as multiples of them, and how strongly it is
 * pulled towards them. Chosen by simulation: docs/research/fit-limits.md.
 */
const HEIGHT_LIMITS = [0.5, 1.6] as const;
const BRIDGING_LIMITS = [0.5, 2] as const;
const HEIGHT_SPREAD = 0.25;
const BRIDGING_SPREAD = 0.3;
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
		planStale(state) ||
		stripsReturned(state) ||
		(basis !== undefined && basis !== planBasis(state))
	);
}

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

/** The fit of each round on its own, which many views ask for on every change. */
const judgedAlone = new WeakMap<Round, { key: string; fit: JudgedFit }>();

function judgeAlone(state: SessionState, round: Round): JudgedFit {
	const { tapeHeight, bridgingLength } = state.settings;
	const key = JSON.stringify([tapeHeight, bridgingLength, piecesById(state, round.addedIds)]);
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
	state.rounds.map((round) => judgeAlone(state, round));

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
		!judgeAlone(state, previous).accepted;
	if (remeasured) return null;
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
	const [first, second] = state.rounds.slice(-2).map((round) => judgeAlone(state, round));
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

/** The arguments of `planStrips`, all of them cloneable. */
export interface PlanRequest {
	points: Point[];
	heights: number[];
	existing: Rect[];
	options: PlanOptions;
}

/**
 * The strip of an open line scan stays planned, so it is planned around like one stuck on.
 *
 * @param state - Session.
 * @returns What to plan from, or `null` without a measurement.
 */
export function planRequest(state: SessionState): PlanRequest | null {
	const latest = state.measurements.at(-1);
	const heights = effectiveHeights(state);
	if (!latest || !heights) return null;
	const { settings } = state;
	const model = tapeModelOf(state);
	const held = openScanStrip(state);
	const { x0, x1, y0, y1 } = latest;
	return {
		points: latest.points,
		heights: heights.map((height, i) => height + predictedRise(held, latest.points[i], model)),
		existing: [...state.placed, ...held].map(({ x0, x1, y0, y1 }) => ({ x0, x1, y0, y1 })),
		options: {
			...model,
			rollWidth: settings.tapeWidth,
			bedWidth: settings.bedWidth,
			bedDepth: settings.bedDepth,
			maxLayers: settings.maxLayers,
			freedom: planeFreedomOf(settings),
			step: settings.placementStep,
			maxStrips: MAX_STRIPS_PER_PLAN - held.length,
			noise: settings.probeNoise,
			tapeCost: settings.tapeCost,
			region: { x0, x1, y0, y1 }
		}
	};
}

/** The latest heights as they are now, plane removed. */
const flatnessNow = (state: SessionState) =>
	flatness(
		planeResidual(
			state.measurements.at(-1)!.points,
			effectiveHeights(state)!,
			planeFreedomOf(state.settings)
		)
	);

/**
 * @param state - Session that {@link planRequest} was made from.
 * @param plan - What `planStrips` made of the request.
 * @returns The session with the planned pieces replaced by the new ones.
 */
export function applyPlan(state: SessionState, plan: Plan): SessionState {
	const held = openScanStrip(state);
	const added = numberStrips(
		plan.strips.map((strip, i) => ({ ...strip, id: state.nextId + i })),
		Math.max(0, ...[...state.placed, ...held].map((piece) => piece.number))
	);
	const next = { ...state, planned: [...held, ...added], nextId: state.nextId + added.length };
	const planSummary: PlanSummary = {
		before: held.length ? flatnessNow(state) : plan.before,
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
	const model = tapeModelOf(state);
	const residual = planeResidual(
		points,
		effectiveHeights(state)!.map(
			(height, i) => height + predictedRise(state.planned, points[i], model)
		),
		planeFreedomOf(state.settings)
	);
	const planSummary: PlanSummary = {
		before: flatnessNow(state),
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
	if (!request) return state;
	const { points, heights, existing, options } = request;
	return applyPlan(state, planStrips(points, heights, existing, options));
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
