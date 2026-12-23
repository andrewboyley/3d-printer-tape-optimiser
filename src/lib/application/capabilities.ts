/** @module What this copy of the app can do, fixed when it is built (ADR 0004). */

export interface Capabilities {
	/** A printer can be reached: connect, move, probe and read its config. */
	printerControl: boolean;
}

/** Why a command that needs a printer is unavailable in a copy that cannot reach one. */
export const NO_PRINTER = 'needs the app running next to the printer';
