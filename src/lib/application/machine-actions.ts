/** @module Use cases that only command the printer: home, park, idle timer, edge check, e-stop. */
import { correctedOrigin, EDGE_CHECK_POINT } from '../domain/geometry.ts';
import { changeSettings } from '../domain/settings.ts';
import { travelLimits } from './bed-reach.ts';
import type { AppContext } from './context.ts';
import { NotReadyError } from './errors.ts';
import { runGcode } from './gcode.ts';
import { requireIdle, requirePrinterReady } from './guards.ts';

const HOMING_TIMEOUT_MS = 5 * 60_000;
const PARK_HEIGHT = 60;
const PARK_HEADROOM = 10;
const PARK_FROM_BACK = 12;
const EDGE_CHECK_HEIGHT = 10;

const move = (context: AppContext, script: string, timeoutMs?: number) =>
	context.activity.run(() => runGcode(context, script, { timeoutMs }));

/**
 * Homes all axes. The caller confirms with the user that nothing is in the way.
 *
 * @param context - Dependencies.
 */
export async function homeAll(context: AppContext): Promise<void> {
	requirePrinterReady(context, 'homing-not-required');
	await move(context, 'G28', HOMING_TIMEOUT_MS);
}

/**
 * Moves the head up and to the back so the bed is free for taping.
 *
 * @param context - Dependencies.
 */
export async function parkForTaping(context: AppContext): Promise<void> {
	requirePrinterReady(context);
	const { min, max } = travelLimits(context);
	const currentHeight = context.printer.status().position?.[2] ?? 0;
	const z = Math.min(max[2] - PARK_HEADROOM, Math.max(PARK_HEIGHT, currentHeight));
	await move(
		context,
		`G90\nG1 Z${z} F900\nG1 X${(min[0] + max[0]) / 2} Y${max[1] - PARK_FROM_BACK} F6000`
	);
}

/** @param context - Dependencies. */
export async function keepMotorsOn(context: AppContext): Promise<void> {
	requirePrinterReady(context, 'homing-not-required');
	await runGcode(context, 'SET_IDLE_TIMEOUT TIMEOUT=3600');
}

/**
 * Switches the bed off and restores a 10 minute idle timeout.
 *
 * @param context - Dependencies.
 */
export async function endTapingSession(context: AppContext): Promise<void> {
	requirePrinterReady(context, 'homing-not-required');
	await runGcode(context, 'M140 S0\nSET_IDLE_TIMEOUT TIMEOUT=600');
}

/**
 * Sends the nozzle to the point whose distance from the plate edges the user measures.
 *
 * @param context - Dependencies.
 */
export async function moveToEdgeCheck(context: AppContext): Promise<void> {
	requirePrinterReady(context);
	const { originX, originY } = context.store.state.settings;
	const [x, y] = EDGE_CHECK_POINT;
	await move(
		context,
		`G90\nG1 Z${EDGE_CHECK_HEIGHT} F900\nG1 X${x + originX} Y${y + originY} F6000`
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
export async function emergencyStop({ printer, notices }: AppContext): Promise<void> {
	if (printer.connectionState !== 'connected')
		throw new NotReadyError('Not connected, EMERGENCY STOP not sent');
	await printer.emergencyStop();
	notices.notify('EMERGENCY STOP sent');
}
