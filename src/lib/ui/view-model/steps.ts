/** @module The four-step progress tracker: which step is next and what to do there. */
import type { PrinterReadiness } from '../../application/guards.ts';
import { owedMeasurement } from '../../domain/session/fitting.ts';
import { hasMeasurement, type SessionState } from '../../domain/session/state.ts';
import { planStatusOf, type PlanStatus } from './plan-status.ts';
import { comparisonAdvice, type Probing } from './reports.ts';
import { stripCount } from './strips.ts';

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
 * @param printer - Connection, and what it could probe.
 * @param plan - State of the plan; from the session alone by default.
 * @returns Every step's state and the next instruction.
 */
export function progressOf(
	state: SessionState,
	printer: PrinterReadiness & Probing,
	plan: PlanStatus = planStatusOf(state)
): Progress {
	const done = stepsDone(state, plan);
	const locked = stepsLocked(state);
	const [current, next] = nextAction(state, printer, plan);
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
	const on = stripCount(pending);
	const total = stripCount([...pending, ...planned]);
	if (total <= STRIPS_BEFORE_REMEASURE) return null;
	return { on, left: Math.max(0, STRIPS_BEFORE_REMEASURE - on) };
}

/**
 * How to get the next measurement, so that it can be compared with the earlier one. `again` ends the
 * advice only where it is to measure the grid.
 */
function measureAgain(
	state: SessionState,
	printer: PrinterReadiness & Probing,
	again = ''
): string {
	const { offline } = printer;
	const { by } = comparisonAdvice(state, printer);
	if (offline || by === 'paste')
		return `put the sheet back, probe a new mesh and ${offline ? 'paste' : 'paste or import'} it in step 1`;
	const connect = printer.connected ? '' : 'connect to the printer (top bar), ';
	if (by === 'klipper')
		return `${connect}put the sheet back and press “Have Klipper probe a new mesh” in step 1`;
	const restore = by === 'gridSettings' ? 'set Grid settings back as step 1 says, ' : '';
	return `${connect}${restore}put the sheet back and press Measure grid in step 1${again}`;
}

function stepsDone(state: SessionState, plan: PlanStatus): boolean[] {
	// Nothing after measuring is done while the plan may still ask for more tape.
	const ready = plan.state === 'current' || plan.state === 'changed';
	const measured = hasMeasurement(state);
	const planned = state.planned.length;
	const pending = state.placed.some((piece) => piece.pending);
	return [
		measured,
		ready,
		ready && !planned && state.placed.length > 0,
		ready && state.rounds.length > 0 && !pending && !planned
	];
}

function stepsLocked(state: SessionState): boolean[] {
	const planned = state.planned.length;
	const placed = state.placed.length;
	return [false, !hasMeasurement(state), !planned && !placed, !placed];
}

function nextAction(
	state: SessionState,
	printer: PrinterReadiness & Probing,
	plan: PlanStatus
): [number, string] {
	const { connected, offline } = printer;
	const { planned, placed } = state;
	if (!hasMeasurement(state)) {
		if (offline) return [1, 'paste your bed mesh in step 1.'];
		if (!connected) return [1, 'connect to the printer (top bar).'];
		return [1, 'press Measure grid.'];
	}
	if (plan.state === 'failed') return [2, 'press “Try again” in step 2.'];
	if (plan.state === 'making') return [2, 'wait while the tape is planned.'];
	if (plan.state === 'outdated') return [2, 'wait for the new plan.'];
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
		return [4, `${measureAgain(state, printer, ' again')}.`];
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
