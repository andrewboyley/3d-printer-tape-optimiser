/** @module Use cases on the session as a whole: settings, export, import, reset. */
import { decodeSessionFile, encodeSession } from '../domain/session-codec.ts';
import { createSession } from '../domain/session/state.ts';
import { changeSettings, type Settings } from '../domain/settings.ts';
import type { AppContext } from './context.ts';
import { requireIdle } from './guards.ts';

/**
 * @param context - Dependencies.
 * @param patch - Settings the user changed.
 * @throws {@link ValidationError} For unusable values; nothing changes.
 */
export function updateSettings({ store }: AppContext, patch: Partial<Settings>): void {
	store.replace({ ...store.state, settings: changeSettings(store.state.settings, patch) });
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
 * Deletes all measurements, pieces and settings. The caller confirms with the user.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} While busy.
 */
export function resetSession(context: AppContext): void {
	requireIdle(context);
	context.store.replace(createSession());
}
