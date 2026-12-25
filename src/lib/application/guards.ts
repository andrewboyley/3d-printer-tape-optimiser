/** @module Why a command cannot run now. Buttons show the reason, use cases enforce it. */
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

/** Why a command cannot run: code to decide on, and the words for the user. */
export interface Blocker {
	code:
		| 'offline'
		| 'not-connected'
		| 'klipper-down'
		| 'klipper-not-ready'
		| 'printing'
		| 'print-unknown'
		| 'busy';
	text: string;
}

export const NOT_CONNECTED: Blocker = { code: 'not-connected', text: 'not connected' };
export const PRINTING: Blocker = { code: 'printing', text: 'a print is active' };
export const BUSY: Blocker = { code: 'busy', text: 'busy' };

/**
 * @param context - Dependencies.
 * @returns Why the printer cannot take a command, or `null` if it can.
 */
export function printerBlocker(context: AppContext): Blocker | null {
	const { connected, offline } = printerReadiness(context);
	if (offline) return { code: 'offline', text: NO_PRINTER };
	if (!connected) return NOT_CONNECTED;
	const { klippyState, klippyMessage } = context.printer.status();
	// A restart passes through `disconnected`, so the running command comes first.
	if (klippyState === 'disconnected')
		return context.activity.isBusy ? BUSY : { code: 'klipper-down', text: KLIPPER_DOWN };
	if (klippyState !== 'ready') {
		const why = klippyState ? `: ${klippyMessage || klippyState}` : '';
		return { code: 'klipper-not-ready', text: `Klipper not ready${why}` };
	}
	return printBlocker(context) ?? (context.activity.isBusy ? BUSY : null);
}

/**
 * @param context - Dependencies.
 * @throws {@link NotReadyError} With the reason from {@link printerBlocker}.
 */
export const requirePrinterReady = (context: AppContext): void => refuse(printerBlocker(context));

/** @returns The text with a capital. */
export const sentence = ({ text }: Blocker): string => text[0].toUpperCase() + text.slice(1);

/** @throws {@link NotReadyError} With the text of `why` as a sentence, unless it is `null`. */
export function refuse(why: Blocker | null): void {
	if (why) throw new NotReadyError(sentence(why));
}

/** Whether a print is running or paused, when nothing may be commanded. */
export const isPrinting = ({ printer }: AppContext): boolean =>
	['printing', 'paused'].includes(printer.status().printState ?? '');

/**
 * @param context - Dependencies.
 * @returns That a print is active, or that a ready Klipper does not rule it out; otherwise `null`.
 */
export function printBlocker(context: AppContext): Blocker | null {
	if (isPrinting(context)) return PRINTING;
	const { klippyState, printState } = context.printer.status();
	if (klippyState !== 'ready' || printState) return null;
	const text =
		printState === null
			? 'Klipper does not say whether it is printing: add [virtual_sdcard] to printer.cfg'
			: 'waiting for Klipper to say whether it is printing';
	return { code: 'print-unknown', text };
}

/**
 * For changes that would pull the session from under a running command.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} While a command is in progress.
 */
export function requireIdle({ activity }: AppContext): void {
	if (activity.isBusy) refuse(BUSY);
}
