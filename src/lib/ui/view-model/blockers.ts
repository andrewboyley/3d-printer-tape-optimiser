/** @module Why each command button cannot work now; `''` means it can. */
import { NO_PRINTER } from '../../application/capabilities.ts';
import type { AppContext } from '../../application/context.ts';
import { measurementBlocker, printerBlocker } from '../../application/guards.ts';
import { preparationBlocker } from '../../application/prepare.ts';

/** Reasons by command. */
export interface Blockers {
	restart: string;
	home: string;
	park: string;
	idleLong: string;
	idleEnd: string;
	grid: string;
	meshProbe: string;
	mesh: string;
	meshFile: string;
	plan: string;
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
	const ready = printerBlocker(context);
	const preparable = preparationBlocker(context);
	const busy = context.activity.isBusy ? 'busy' : '';
	const connected = context.printer.connectionState === 'connected';
	return {
		restart: preparable,
		meshProbe: preparable,
		home: ready,
		park: ready,
		idleLong: ready,
		idleEnd: ready,
		grid: preparable,
		mesh: ready,
		meshFile: busy,
		plan: busy || measurementBlocker(context.store.state),
		edgeGo: ready,
		readScrews: context.capabilities.printerControl
			? busy || (connected ? '' : 'not connected')
			: NO_PRINTER,
		session: busy
	};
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
