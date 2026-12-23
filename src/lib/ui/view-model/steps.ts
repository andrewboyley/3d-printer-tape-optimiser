/** @module The five-step progress tracker: which step is next and what to do there. */
import type { SessionState } from '../../domain/session/state.ts';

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
}

/** What the tracker needs to know about the printer. */
export interface PrinterHint {
	connected: boolean;
	homed: boolean;
	/** No printer can ever be reached: meshes are uploaded and line-scan calibration is skipped. */
	offline?: boolean;
}

const NAMES = ['Measure', 'Plan', 'Calibrate', 'Place', 'Verify'];

/**
 * @param state - Session.
 * @param printer - Connection and homing.
 * @returns Every step's state and the next instruction.
 */
export function progressOf(state: SessionState, printer: PrinterHint): Progress {
	const done = stepsDone(state, printer);
	const locked = stepsLocked(state, printer);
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
	return { steps, current, next };
}

const isCalibrated = (state: SessionState) => !!(state.fitted || state.lineScan?.after);

function stepsDone(state: SessionState, { offline }: PrinterHint): boolean[] {
	const measured = state.measurements.length > 0;
	const planned = state.planned.length;
	const pending = state.placed.some((piece) => piece.pending);
	const scanOpen = !offline && !!state.lineScan && !state.lineScan.after;
	return [
		measured,
		measured && !!state.planSummary,
		isCalibrated(state),
		!!state.planSummary && !planned && state.placed.length > 0 && !scanOpen,
		state.rounds.length > 0 && !pending && !planned
	];
}

function stepsLocked(state: SessionState, { offline }: PrinterHint): boolean[] {
	const planned = state.planned.length;
	const placed = state.placed.length;
	return [
		false,
		!state.measurements.length,
		!isCalibrated(state) && (offline || (!state.lineScan && !planned)),
		!planned && !placed,
		!placed
	];
}

function nextAction(state: SessionState, printer: PrinterHint): [number, string] {
	const { connected, homed, offline } = printer;
	const { lineScan, planned, placed } = state;
	if (!state.measurements.length) {
		if (offline) return [1, 'upload your Klipper mesh in step 1.'];
		if (!connected) return [1, 'connect to the printer (top bar).'];
		return [1, homed ? 'press Measure grid.' : 'press Home all, then Measure grid.'];
	}
	if (!offline && lineScan && !lineScan.after) {
		const stuck = placed.some((piece) => !lineScan.placedIdsBefore.includes(piece.id));
		return [
			3,
			stuck
				? 'put the sheet back, then press "2. … measure after".'
				: 'stick piece #1 as listed in step 4, click Placed, put the sheet back, then measure after.'
		];
	}
	if (!state.planSummary) return [2, 'press Re-plan.'];
	if (!offline && planned.length && !placed.length && !isCalibrated(state))
		return [3, 'press "1. Measure before" (or skip: place the tape in step 4).'];
	if (planned.length) return [4, 'stick the planned pieces and mark each one placed.'];
	if (placed.some((piece) => piece.pending))
		return [
			5,
			offline
				? 'put the sheet back, probe a new mesh and upload it in step 1.'
				: 'put the sheet back and press Measure grid in step 1 again.'
		];
	if (placed.length) return [5, 'done: the plan cannot improve this bed any further.'];
	return [2, 'no tape needed: the bed is already within probe noise.'];
}
