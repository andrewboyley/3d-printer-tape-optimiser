/** @module Why a command cannot run now. Buttons show the reason, use cases enforce it. */
import type { AppContext } from './context.ts';
import { NotReadyError } from './errors.ts';

/** Whether a command moves relative to the homed position. */
export type Homing = 'homing-required' | 'homing-not-required';

/**
 * @param context - Dependencies.
 * @param homing - Whether the command needs a homed printer.
 * @returns Why the printer cannot take a command, or `''` if it can.
 */
export function printerBlocker(
	{ printer, activity }: AppContext,
	homing: Homing = 'homing-required'
): string {
	if (printer.connectionState !== 'connected') return 'not connected';
	const { klippyState, klippyMessage, printState, homedAxes } = printer.status();
	if (klippyState !== 'ready')
		return `Klipper not ready${klippyState ? `: ${klippyMessage || klippyState}` : ''}`;
	if (printState === 'printing' || printState === 'paused') return 'a print is active';
	if (activity.isBusy) return 'busy';
	if (homing === 'homing-required' && homedAxes !== 'xyz') return 'not homed (Home all first)';
	return '';
}

/**
 * @param context - Dependencies.
 * @param homing - Whether the command needs a homed printer.
 * @throws {@link NotReadyError} With the reason from {@link printerBlocker}.
 */
export function requirePrinterReady(context: AppContext, homing?: Homing): void {
	const why = printerBlocker(context, homing);
	if (why) throw new NotReadyError(why[0].toUpperCase() + why.slice(1));
}

/**
 * For changes that would pull the session from under a running command.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} While a command is in progress.
 */
export function requireIdle({ activity }: AppContext): void {
	if (activity.isBusy) throw new NotReadyError('Busy');
}
