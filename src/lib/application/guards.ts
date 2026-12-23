/** @module Why a command cannot run now. Buttons show the reason, use cases enforce it. */
import { hasMeasurement, type SessionState } from '../domain/session/state.ts';
import { NO_PRINTER } from './capabilities.ts';
import type { AppContext } from './context.ts';
import { NotReadyError } from './errors.ts';

/** Whether a command moves relative to the homed position. */
export type Homing = 'homing-required' | 'homing-not-required';

/** Where the printer stands, for the blockers and the step tracker. */
export interface PrinterReadiness {
	connected: boolean;
	homed: boolean;
	/** No printer can ever be reached: meshes are pasted and line-scan calibration is skipped. */
	offline?: boolean;
}

/**
 * @param context - Dependencies.
 * @returns Connection, homing and whether there can be a printer at all.
 */
export const printerReadiness = ({ printer, capabilities }: AppContext): PrinterReadiness => ({
	connected: printer.connectionState === 'connected',
	homed: printer.status().homedAxes === 'xyz',
	offline: !capabilities.printerControl
});

/**
 * @param state - Session.
 * @returns Why a command that needs a measured bed cannot run, or `''`.
 */
export const measurementBlocker = (state: SessionState): string =>
	hasMeasurement(state) ? '' : 'measure the bed first';

/**
 * @param context - Dependencies.
 * @param homing - Whether the command needs a homed printer.
 * @returns Why the printer cannot take a command, or `''` if it can.
 */
export function printerBlocker(context: AppContext, homing: Homing = 'homing-required'): string {
	const { connected, homed, offline } = printerReadiness(context);
	if (offline) return NO_PRINTER;
	if (!connected) return 'not connected';
	const { klippyState, klippyMessage, printState } = context.printer.status();
	if (klippyState !== 'ready')
		return `Klipper not ready${klippyState ? `: ${klippyMessage || klippyState}` : ''}`;
	if (printState === 'printing' || printState === 'paused') return 'a print is active';
	if (context.activity.isBusy) return 'busy';
	if (homing === 'homing-required' && !homed) return 'not homed (Home all first)';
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
