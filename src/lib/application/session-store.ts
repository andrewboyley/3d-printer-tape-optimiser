/** @module Holds the one live session, saves every change and tells listeners about it. */
import { decodeStoredSession, encodeSession } from '../domain/session-codec.ts';
import { createSession, type SessionState, type Transition } from '../domain/session/state.ts';
import type { NoticePort } from './ports/notice-port.ts';
import type { Unsubscribe } from './ports/printer-port.ts';
import type { StoragePort } from './ports/storage-port.ts';

/** The session as the application sees it. */
export class SessionStore {
	private session: SessionState;
	private readonly listeners = new Set<() => void>();

	/**
	 * Restores the saved session, or starts an empty one.
	 *
	 * @param storage - Where the session is kept.
	 * @param notices - Log.
	 */
	constructor(
		private readonly storage: StoragePort,
		private readonly notices: NoticePort
	) {
		this.session = this.restore();
	}

	/** The current session. */
	get state(): SessionState {
		return this.session;
	}

	/** @param next - New session, saved immediately. */
	replace(next: SessionState): void {
		this.session = next;
		this.storage.write(encodeSession(next));
		for (const listener of this.listeners) listener();
	}

	/** @param transition - New session and what to tell the user about it. */
	apply({ state, notices }: Transition): void {
		for (const notice of notices) this.notices.notify(notice);
		this.replace(state);
	}

	/**
	 * @param listener - Called after every change.
	 * @returns Stops the calls.
	 */
	subscribe(listener: () => void): Unsubscribe {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private restore(): SessionState {
		const text = this.storage.read();
		if (text === null) return createSession();
		try {
			const { state, notices } = decodeStoredSession(text);
			for (const notice of notices) this.notices.notify(notice);
			return state;
		} catch (error) {
			this.storage.preserveUnreadable(text);
			this.notices.notify(`ERROR: saved session ignored (${(error as Error).message})`);
			return createSession();
		}
	}
}
