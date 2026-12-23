/** @module The user's log: receives notices and opens itself for problems. */
import type { NoticePort } from '../../application/ports/notice-port.ts';

const NEEDS_ATTENTION = /^(ERROR|!!|websocket error|setup failed)/;

/** Log lines shown in the log card. */
export class LogBook implements NoticePort {
	lines = $state.raw<string[]>([]);
	/** Whether the log card is expanded. */
	open = $state(false);

	notify(message: string): void {
		this.lines = [...this.lines, message];
		if (NEEDS_ATTENTION.test(message)) this.open = true;
	}
}
