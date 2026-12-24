/** @module Use cases that only command the printer: restart, home, park, idle timer, edge check, e-stop. */
import { correctedOrigin, EDGE_CHECK_POINT } from '../domain/geometry.ts';
import { changeSettings } from '../domain/settings.ts';
import { travelLimits } from './bed-reach.ts';
import type { AppContext } from './context.ts';
import { NotReadyError } from './errors.ts';
import { runGcode } from './gcode.ts';
import { requireIdle, requirePrinterReady } from './guards.ts';
import {
	catchUp,
	home,
	needsRestart,
	preparationBlocker,
	restart,
	startSequence,
	type CommandControl
} from './prepare.ts';

const HOMING_TIMEOUT_MS = 5 * 60_000;
const PARK_HEIGHT = 60;
const PARK_HEADROOM = 10;
const PARK_FROM_BACK = 12;
const EDGE_CHECK_HEIGHT = 10;

/**
 * Restarts a Klipper that is shut down or in error. The caller confirms with the user.
 *
 * @param context - Dependencies.
 * @param control - Abort and progress.
 * @throws With Klipper's message if it does not come back ready. It is not tried again.
 */
export async function restartFirmware(
	context: AppContext,
	control: CommandControl = {}
): Promise<void> {
	const why = preparationBlocker(context);
	if (why) throw new NotReadyError(why);
	if (!needsRestart(context.printer.status().klippyState))
		throw new NotReadyError('Klipper is not shut down');
	await context.activity.run(async () => {
		const sequence = startSequence(context, control);
		try {
			await catchUp(context);
			sequence.checkpoint();
			if (needsRestart(context.printer.status().klippyState)) await restart(context, sequence);
		} finally {
			sequence.progress('');
		}
	});
}

/**
 * Homes all axes. The caller confirms with the user that nothing is in the way.
 *
 * @param context - Dependencies.
 */
export async function homeAll(context: AppContext): Promise<void> {
	requirePrinterReady(context);
	await context.activity.run(() => runGcode(context, 'G28', { timeoutMs: HOMING_TIMEOUT_MS }));
}

/** Moves, homing first if needed and confirmed. */
async function move(
	context: AppContext,
	script: () => string,
	control: CommandControl
): Promise<void> {
	requirePrinterReady(context);
	const homes = context.printer.status().homedAxes !== 'xyz';
	if (homes && !control.confirmed?.home)
		throw new NotReadyError('The printer is no longer homed: press the button again');
	await context.activity.run(async () => {
		const sequence = startSequence(context, control);
		try {
			if (homes) {
				await catchUp(context);
				sequence.checkpoint();
				await home(sequence);
			}
			if (homes) sequence.progress('Moving…');
			await sequence.step('Moving', () => sequence.send(script()));
		} finally {
			sequence.progress('');
		}
	});
}

/**
 * Moves the head up and to the back so the bed is free for taping.
 *
 * @param context - Dependencies.
 * @param control - Confirmation of homing, abort and progress.
 */
export async function parkForTaping(
	context: AppContext,
	control: CommandControl = {}
): Promise<void> {
	await move(
		context,
		() => {
			const { min, max } = travelLimits(context);
			const currentHeight = context.printer.status().position?.[2] ?? 0;
			const z = Math.min(max[2] - PARK_HEADROOM, Math.max(PARK_HEIGHT, currentHeight));
			return `G90\nG1 Z${z} F900\nG1 X${(min[0] + max[0]) / 2} Y${max[1] - PARK_FROM_BACK} F6000`;
		},
		control
	);
}

/** @param context - Dependencies. */
export async function keepMotorsOn(context: AppContext): Promise<void> {
	requirePrinterReady(context);
	await runGcode(context, 'SET_IDLE_TIMEOUT TIMEOUT=3600');
}

/**
 * Switches the bed off and restores a 10 minute idle timeout.
 *
 * @param context - Dependencies.
 */
export async function endTapingSession(context: AppContext): Promise<void> {
	requirePrinterReady(context);
	await runGcode(context, 'M140 S0\nSET_IDLE_TIMEOUT TIMEOUT=600');
}

/**
 * Switches the bed heater off.
 *
 * @param context - Dependencies.
 */
export async function bedOff(context: AppContext): Promise<void> {
	requirePrinterReady(context);
	await runGcode(context, 'M140 S0');
}

/**
 * Sends the nozzle to the point whose distance from the plate edges the user measures.
 *
 * @param context - Dependencies.
 * @param control - Confirmation of homing, abort and progress.
 */
export async function moveToEdgeCheck(
	context: AppContext,
	control: CommandControl = {}
): Promise<void> {
	await move(
		context,
		() => {
			const { originX, originY } = context.store.state.settings;
			const [x, y] = EDGE_CHECK_POINT;
			return `G90\nG1 Z${EDGE_CHECK_HEIGHT} F900\nG1 X${x + originX} Y${y + originY} F6000`;
		},
		control
	);
}

/**
 * @param context - Dependencies.
 * @param fromLeft - Ruler distance from the left edge to the nozzle.
 * @param fromFront - Ruler distance from the front edge to the nozzle.
 * @throws {@link NotReadyError} While busy or when a distance is missing.
 */
export function applyEdgeCheck(context: AppContext, fromLeft: number, fromFront: number): void {
	requireIdle(context);
	if (!fromLeft || !fromFront) throw new NotReadyError('Enter both distances');
	const { state } = context.store;
	const origin = correctedOrigin(state.settings, fromLeft, fromFront);
	context.store.replace({ ...state, settings: changeSettings(state.settings, origin) });
	context.notices.notify(`edge offsets now X ${origin.originX}, Y ${origin.originY}`);
}

/**
 * Works whatever the app is doing.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} If not connected, so the user knows nothing was sent.
 */
export async function emergencyStop({ printer, notices, activity }: AppContext): Promise<void> {
	// First, so that no running command goes on even if the stop cannot be sent.
	activity.halt();
	if (printer.connectionState !== 'connected')
		throw new NotReadyError('Not connected, EMERGENCY STOP not sent');
	await printer.emergencyStop();
	notices.notify('EMERGENCY STOP sent');
}
