/** @module The five-step progress tracker: which step is next and what to do there. */
import type { PrinterReadiness } from '../../application/guards.ts';
import { owedMeasurement } from '../../domain/session/fitting.ts';
import {
	hasMeasurement,
	isCalibrated,
	lineScanOpen,
	lineStripNumber,
	piecesSinceLineScan,
	type SessionState
} from '../../domain/session/state.ts';

/**
 * While the tape figures are guesses, this many strips go on before measuring again: enough to fit
 * them, few enough that a wrong guess has not wasted tape.
 */
export const STRIPS_BEFORE_REMEASURE = 4;

/** How a step is shown. */
export type StepState = 'current' | 'done' | 'locked' | 'optional' | 'todo';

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
const NAMES = ['Measure', 'Plan', 'Calibrate', 'Place', 'Verify'];
const LINE_SCAN = 3;

/**
 * @param state - Session.
 * @param printer - Connection and homing.
 * @returns Every step's state and the next instruction.
 */
export function progressOf(state: SessionState, printer: PrinterReadiness): Progress {
	const done = stepsDone(state, printer);
	const locked = stepsLocked(state, printer);
	const [current, next] = nextAction(state, printer);
	const steps = NAMES.map((name, i): Step => {
		const open = i + 1 === LINE_SCAN ? 'optional' : 'todo';
		const resting = done[i] ? 'done' : locked[i] ? 'locked' : open;
		return {
			number: i + 1,
			name,
			done: done[i],
			state: i + 1 === current ? 'current' : resting
		};
	});
	const scanning = !printer.offline && lineScanOpen(state);
	const measureNow =
		remeasure(state, printer)?.left === 0 || (!scanning && !!owedMeasurement(state));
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
function remeasure(
	state: SessionState,
	{ offline }: PrinterReadiness
): { on: number; left: number } | null {
	const { planned, placed, rounds } = state;
	if (isCalibrated(state) || rounds.length || !planned.length) return null;
	if (!offline && lineScanOpen(state)) return null;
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

function stepsDone(state: SessionState, { offline }: PrinterReadiness): boolean[] {
	const measured = hasMeasurement(state);
	const planned = state.planned.length;
	const pending = state.placed.some((piece) => piece.pending);
	const scanOpen = !offline && lineScanOpen(state);
	return [
		measured,
		measured && !!state.planSummary,
		// A scan whose result was not believed leaves the step open.
		!!state.fitted,
		!!state.planSummary && !planned && state.placed.length > 0 && !scanOpen,
		state.rounds.length > 0 && !pending && !planned
	];
}

function stepsLocked(state: SessionState, { offline }: PrinterReadiness): boolean[] {
	const planned = state.planned.length;
	const placed = state.placed.length;
	return [
		false,
		!hasMeasurement(state),
		!isCalibrated(state) && (offline || (!state.lineScan && !planned)),
		!planned && !placed,
		!placed
	];
}

function nextAction(state: SessionState, printer: PrinterReadiness): [number, string] {
	const { connected, homed, offline } = printer;
	const { planned, placed } = state;
	if (!hasMeasurement(state)) {
		if (offline) return [1, 'paste your bed mesh in step 1.'];
		if (!connected) return [1, 'connect to the printer (top bar).'];
		return [1, homed ? 'press Measure grid.' : 'press Home all, then Measure grid.'];
	}
	if (!offline && lineScanOpen(state)) {
		const stuck = piecesSinceLineScan(state).length > 0;
		return [
			3,
			stuck
				? 'put the sheet back, then press "2. … measure after".'
				: `stick strip ${lineStripNumber(state)} as listed in step 4, press "Mark placed" by the bed map, put the sheet back, then measure after.`
		];
	}
	if (!state.planSummary) return [2, 'wait while the tape is planned.'];
	if (owedMeasurement(state))
		return [
			5,
			`${measureAgain(state, printer)}${planned.length ? ', before adding more tape' : ''}.`
		];
	const first = remeasure(state, printer);
	if (first?.left === 0)
		return [
			5,
			`${first.on} strips are on: ${measureAgain(state, printer)}. Then follow the new plan.`
		];
	if (first && placed.length)
		return [
			4,
			`stick ${first.left} more, mark ${first.left > 1 ? 'them' : 'it'} placed, then measure again.`
		];
	if (first)
		return [
			4,
			`stick the first ${STRIPS_BEFORE_REMEASURE} strips and mark each placed, then measure again.`
		];
	if (planned.length) return [4, 'stick the planned pieces and mark each one placed.'];
	if (placed.some((piece) => piece.pending)) {
		const again = measureAgain(state, printer);
		return [5, `${again}${again.includes('Measure grid') ? ' again' : ''}.`];
	}
	if (placed.length) return [5, `done: the plan cannot improve this bed any further. ${PEELED}`];
	return [2, `no tape needed: the bed is already within probe noise. ${PEELED}`];
}
