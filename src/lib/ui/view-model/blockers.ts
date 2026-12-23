/** @module Why each command button cannot work now; `''` means it can. */
import { currentReach } from '../../application/bed-reach.ts';
import { NO_PRINTER } from '../../application/capabilities.ts';
import type { AppContext } from '../../application/context.ts';
import { measurementBlocker, printerBlocker } from '../../application/guards.ts';
import { lineScanPoints, MIN_LINE_SCAN_POINTS } from '../../domain/sampling.ts';
import { lineStripNumber, piecesSinceLineScan } from '../../domain/session/state.ts';

/** Reasons by command. */
export interface Blockers {
	home: string;
	park: string;
	idleLong: string;
	idleEnd: string;
	grid: string;
	mesh: string;
	meshFile: string;
	plan: string;
	lineBefore: string;
	lineAfter: string;
	edgeGo: string;
	readScrews: string;
	/** For import, reset and other changes of the whole session. */
	session: string;
}

/**
 * @param context - Dependencies.
 * @returns The reason per command.
 */
export function commandBlockers(context: AppContext): Blockers {
	const anywhere = printerBlocker(context, 'homing-not-required');
	const homed = printerBlocker(context);
	const busy = context.activity.isBusy ? 'busy' : '';
	const connected = context.printer.connectionState === 'connected';
	return {
		home: anywhere,
		park: homed,
		idleLong: anywhere,
		idleEnd: anywhere,
		grid: homed,
		mesh: anywhere,
		meshFile: busy,
		plan: busy || measurementBlocker(context.store.state),
		lineBefore: homed || lineBeforeReason(context),
		lineAfter: homed || lineAfterReason(context),
		edgeGo: homed,
		readScrews: context.capabilities.printerControl
			? busy || (connected ? '' : 'not connected')
			: NO_PRINTER,
		session: busy
	};
}

function lineBeforeReason(context: AppContext): string {
	const { planned } = context.store.state;
	const unmeasured = measurementBlocker(context.store.state);
	if (unmeasured) return unmeasured;
	if (!planned[0]) return 'nothing planned';
	return lineScanPoints(planned[0], currentReach(context)).length < MIN_LINE_SCAN_POINTS
		? `strip ${planned[0].number} is too close to the unreachable area`
		: '';
}

function lineAfterReason(context: AppContext): string {
	const { lineScan } = context.store.state;
	const unmeasured = measurementBlocker(context.store.state);
	if (unmeasured) return unmeasured;
	if (!lineScan) return "measure 'before' first";
	if (lineScan.after) return 'line already measured';
	return piecesSinceLineScan(context.store.state).length
		? ''
		: `mark strip ${lineStripNumber(context.store.state)} placed first`;
}

/**
 * @param commands - Button captions with their reasons.
 * @returns One line explaining the disabled buttons of a group.
 */
export function unavailableText(commands: readonly (readonly [string, string])[]): string {
	const off = commands.filter(([, why]) => why);
	const reasons = [...new Set(off.map(([, why]) => why))];
	if (!off.length) return '';
	if (reasons.length === 1) return `Unavailable: ${reasons[0]}`;
	return off.map(([caption, why]) => `${caption}: ${why}`).join(' · ');
}
