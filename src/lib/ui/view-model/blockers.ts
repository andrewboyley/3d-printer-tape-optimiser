/** @module Why each command button cannot work now; `''` means it can. */
import { currentReach } from '../../application/bed-reach.ts';
import type { AppContext } from '../../application/context.ts';
import { printerBlocker } from '../../application/guards.ts';
import { lineScanPoints, MIN_LINE_SCAN_POINTS } from '../../domain/sampling.ts';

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
	const measured = context.store.state.measurements.length > 0;
	const connected = context.printer.connectionState === 'connected';
	return {
		home: anywhere,
		park: homed,
		idleLong: anywhere,
		idleEnd: anywhere,
		grid: homed,
		mesh: anywhere,
		meshFile: busy,
		plan: busy || (measured ? '' : 'measure the bed first'),
		lineBefore: homed || lineBeforeReason(context),
		lineAfter: homed || lineAfterReason(context),
		edgeGo: homed,
		readScrews: busy || (connected ? '' : 'not connected'),
		session: busy
	};
}

function lineBeforeReason(context: AppContext): string {
	const { measurements, planned } = context.store.state;
	if (!measurements.length) return 'measure the bed first';
	if (!planned[0]) return 'nothing planned';
	return lineScanPoints(planned[0], currentReach(context)).length < MIN_LINE_SCAN_POINTS
		? 'piece #1 is too close to the unreachable area'
		: '';
}

function lineAfterReason(context: AppContext): string {
	const { measurements, lineScan, placed } = context.store.state;
	if (!measurements.length) return 'measure the bed first';
	if (!lineScan) return "measure 'before' first";
	if (lineScan.after) return 'already calibrated';
	return placed.some((piece) => !lineScan.placedIdsBefore.includes(piece.id))
		? ''
		: 'mark piece #1 placed first';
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
