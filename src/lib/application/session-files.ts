/** @module Use cases on the session as a whole: settings, export, import, reset. */
import { decodeSessionFile, encodeSession } from '../domain/session-codec.ts';
import { recordPlanInputs, refit } from '../domain/session/fitting.ts';
import { createSession, startedOver } from '../domain/session/state.ts';
import { changeSettings, type Settings } from '../domain/settings.ts';
import type { AppContext } from './context.ts';
import { requireIdle } from './guards.ts';

/**
 * @param context - Dependencies.
 * @param patch - Settings the user changed.
 * @throws {@link ValidationError} For unusable values; nothing changes.
 */
export function updateSettings({ store }: AppContext, patch: Partial<Settings>): void {
	const settings = changeSettings(store.state.settings, patch);
	const next = { ...recordPlanInputs(store.state), settings };
	// The fit is judged against the entered tape figures, so changing them refits.
	if ('tapeHeight' in patch || 'bridgingLength' in patch) store.apply(refit(next));
	else store.replace(next);
}

/**
 * @param context - Dependencies.
 * @returns The session as indented file content.
 */
export const exportSession = ({ store }: AppContext): string => encodeSession(store.state, 1);

/**
 * @param context - Dependencies.
 * @param text - File content.
 * @throws {@link SessionFormatError} For anything that is not a tape session; nothing changes.
 * @throws {@link NotReadyError} While busy.
 */
export function importSession(context: AppContext, text: string): void {
	requireIdle(context);
	context.store.apply(decodeSessionFile(text));
}

/**
 * Deletes everything about the bed (measurements, strips, fit) and keeps the settings. The caller
 * confirms with the user.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} While busy.
 */
export function startOver(context: AppContext): void {
	requireIdle(context);
	context.store.replace(startedOver(context.store.state));
}

/**
 * Deletes all measurements, pieces and settings. The caller confirms with the user.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} While busy.
 */
export function resetSession(context: AppContext): void {
	requireIdle(context);
	context.store.replace(createSession());
}
