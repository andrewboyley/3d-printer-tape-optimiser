/** @module Why a command cannot run now. Buttons show the reason, use cases enforce it. */
import { hasMeasurement, type SessionState } from '../domain/session/state.ts';
import { NO_PRINTER } from './capabilities.ts';
import type { AppContext } from './context.ts';
import { NotReadyError } from './errors.ts';

/** Where the printer stands, for the blockers and the step tracker. */
export interface PrinterReadiness {
	connected: boolean;
	/** No printer can ever be reached: meshes are pasted. */
	offline?: boolean;
}

/**
 * @param context - Dependencies.
 * @returns Connection and whether there can be a printer at all.
 */
export const printerReadiness = ({ printer, capabilities }: AppContext): PrinterReadiness => ({
	connected: printer.connectionState === 'connected',
	offline: !capabilities.printerControl
});

/** What to do when the Klipper host process itself is gone, which no restart command reaches. */
export const KLIPPER_DOWN =
	'Klipper is not running: start its service on the printer, or switch the printer off and on';

/**
 * @param state - Session.
 * @returns Why a command that needs a measured bed cannot run, or `''`.
 */
export const measurementBlocker = (state: SessionState): string =>
	hasMeasurement(state) ? '' : 'measure the bed first';

/**
 * @param context - Dependencies.
 * @returns Why the printer cannot take a command, or `''` if it can.
 */
export function printerBlocker(context: AppContext): string {
	const { connected, offline } = printerReadiness(context);
	if (offline) return NO_PRINTER;
	if (!connected) return 'not connected';
	const { klippyState, klippyMessage } = context.printer.status();
	// A restart passes through `disconnected`, so the running command comes first.
	if (klippyState === 'disconnected') return context.activity.isBusy ? 'busy' : KLIPPER_DOWN;
	if (klippyState !== 'ready')
		return `Klipper not ready${klippyState ? `: ${klippyMessage || klippyState}` : ''}`;
	if (isPrinting(context)) return 'a print is active';
	if (context.activity.isBusy) return 'busy';
	return '';
}

/**
 * @param context - Dependencies.
 * @throws {@link NotReadyError} With the reason from {@link printerBlocker}.
 */
export const requirePrinterReady = (context: AppContext): void => refuse(printerBlocker(context));

/** @throws {@link NotReadyError} With `why` as a sentence, unless it is `''`. */
export function refuse(why: string): void {
	if (why) throw new NotReadyError(why[0].toUpperCase() + why.slice(1));
}

/** Whether a print is running or paused, when nothing may be commanded. */
export const isPrinting = ({ printer }: AppContext): boolean =>
	['printing', 'paused'].includes(printer.status().printState ?? '');

/**
 * For changes that would pull the session from under a running command.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} While a command is in progress.
 */
export function requireIdle({ activity }: AppContext): void {
	if (activity.isBusy) throw new NotReadyError('Busy');
}
