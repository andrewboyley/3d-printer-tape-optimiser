/** @module Messages for the user's log. */

/** Receives log lines. */
export interface NoticePort {
	/** @param message - One line of text. */
	notify(message: string): void;
}
