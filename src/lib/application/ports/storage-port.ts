/** @module Where the session survives a page reload. */

/** Persistent text storage for one session. */
export interface StoragePort {
	/** @returns The saved session text, or `null` if there is none. */
	read(): string | null;

	/** @param text - Session text replacing the saved one. */
	write(text: string): void;

	/**
	 * Keeps a copy of text that could not be understood, so that saving does not destroy it.
	 *
	 * @param text - The unreadable saved session.
	 */
	preserveUnreadable(text: string): void;
}
