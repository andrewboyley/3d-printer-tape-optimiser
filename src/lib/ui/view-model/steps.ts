/** @module The four-step progress tracker: which step is next and what to do there. */
import type { PrinterReadiness } from '../../application/guards.ts';
import { owedMeasurement } from '../../domain/session/fitting.ts';
import { hasMeasurement, type SessionState } from '../../domain/session/state.ts';

/**
 * While the tape figures are guesses, this many strips go on before measuring again: enough to fit
 * them, few enough that a wrong guess has not wasted tape.
 */
export const STRIPS_BEFORE_REMEASURE = 4;

/** How a step is shown. */
export type StepState = 'current' | 'done' | 'locked' | 'todo';

/** One entry of the tracker. */
export interface Step {
	number: number;
	name: string;
	state: StepState;
	done: boolean;
}

/** What the tracker shows. */
export interface Progress {
	steps: Step[];
	current: number;
	/** Instruction for the current step. */
	next: string;
	/** What an empty bed map asks for. */
	emptyMap: string;
	/** Measuring is advised before more tape goes on. */
	measureNow: boolean;
}

const PEELED = 'Tape peeled off? Start over and measure again.';
const NAMES = ['Measure', 'Plan', 'Place', 'Verify'];

/**
 * @param state - Session.
 * @param printer - Connection.
 * @returns Every step's state and the next instruction.
 */
export function progressOf(state: SessionState, printer: PrinterReadiness): Progress {
	const done = stepsDone(state);
	const locked = stepsLocked(state);
	const [current, next] = nextAction(state, printer);
	const steps = NAMES.map((name, i): Step => {
		const resting = done[i] ? 'done' : locked[i] ? 'locked' : 'todo';
		return {
			number: i + 1,
			name,
			done: done[i],
			state: i + 1 === current ? 'current' : resting
		};
	});
	const measureNow = remeasure(state)?.left === 0 || !!owedMeasurement(state);
	return { steps, current, next, emptyMap: emptyMapText(printer), measureNow };
}

function emptyMapText({ connected, offline }: PrinterReadiness): string {
	if (offline) return 'Paste your bed mesh in step 1';
	return connected ? 'Measure grid' : 'Connect to the printer, then Measure grid';
}

/**
 * The strips stuck since the last measurement and how many more to stick before the next one, or
 * `null` when the plan can be stuck in one go. A rejected fit (rounds, but nothing fitted) ends the
 * advice: asking again would most likely be refused again.
 */
function remeasure({
	fitted,
	planned,
	placed,
	rounds
}: SessionState): { on: number; left: number } | null {
	// A line probed by an older version and not believed is no reason to skip the advice.
	if (fitted || rounds.some(({ kind }) => kind !== 'line') || !planned.length) return null;
	const pending = placed.filter((piece) => piece.pending);
	const on = new Set(pending.map((piece) => piece.number)).size;
	const total = new Set([...pending, ...planned].map((piece) => piece.number)).size;
	if (total <= STRIPS_BEFORE_REMEASURE) return null;
	return { on, left: Math.max(0, STRIPS_BEFORE_REMEASURE - on) };
}

/** How to get the next measurement: the same way as the last, so that the two can be compared. */
function measureAgain({ measurements }: SessionState, { offline }: PrinterReadiness): string {
	// Only meshes have a source; a grid probed here does not share their points.
	if (offline || measurements.at(-1)?.source)
		return `put the sheet back, probe a new mesh and ${offline ? 'paste' : 'paste or import'} it in step 1`;
	return 'put the sheet back and press Measure grid in step 1';
}

function stepsDone(state: SessionState): boolean[] {
	const measured = hasMeasurement(state);
	const planned = state.planned.length;
	const pending = state.placed.some((piece) => piece.pending);
	return [
		measured,
		measured && !!state.planSummary,
		!!state.planSummary && !planned && state.placed.length > 0,
		state.rounds.length > 0 && !pending && !planned
	];
}

function stepsLocked(state: SessionState): boolean[] {
	const planned = state.planned.length;
	const placed = state.placed.length;
	return [false, !hasMeasurement(state), !planned && !placed, !placed];
}

function nextAction(state: SessionState, printer: PrinterReadiness): [number, string] {
	const { connected, offline } = printer;
	const { planned, placed } = state;
	if (!hasMeasurement(state)) {
		if (offline) return [1, 'paste your bed mesh in step 1.'];
		if (!connected) return [1, 'connect to the printer (top bar).'];
		return [1, 'press Measure grid.'];
	}
	if (!state.planSummary) return [2, 'wait while the tape is planned.'];
	if (owedMeasurement(state))
		return [
			4,
			`${measureAgain(state, printer)}${planned.length ? ', before adding more tape' : ''}.`
		];
	const first = remeasure(state);
	if (first?.left === 0)
		return [
			4,
			`${first.on} strips are on: ${measureAgain(state, printer)}. Then follow the new plan.`
		];
	if (first && placed.length)
		return [
			3,
			`stick ${first.left} more, mark ${first.left > 1 ? 'them' : 'it'} placed, then measure again.`
		];
	if (first)
		return [
			3,
			`stick the first ${STRIPS_BEFORE_REMEASURE} strips and mark each placed, then measure again.`
		];
	if (planned.length) return [3, 'stick the planned pieces and mark each one placed.'];
	if (placed.some((piece) => piece.pending)) {
		const again = measureAgain(state, printer);
		return [4, `${again}${again.includes('Measure grid') ? ' again' : ''}.`];
	}
	if (placed.length) return [4, `done: the plan cannot improve this bed any further. ${PEELED}`];
	return [2, `no tape needed: the bed is already within probe noise. ${PEELED}`];
}

/**
 * @param progress - The progress line of the running command.
 * @returns What Stop will do: a G-code command that has been sent cannot be called back.
 */
export const stoppingText = (progress: string): string =>
	progress.startsWith('Grid:')
		? 'Stopping after the current point…'
		: 'Stopping after the running command… Only EMERGENCY STOP halts it now.';
