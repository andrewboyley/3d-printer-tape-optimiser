/** @module Tracks whether a command is in progress, so that only one runs at a time. */

/** The app's busy flag. */
export class PrinterActivity {
	private running = 0;
	private readonly listeners = new Set<() => void>();

	/** Whether a command is in progress. */
	get isBusy(): boolean {
		return this.running > 0;
	}

	/**
	 * @param task - Work during which the app counts as busy.
	 * @returns The task's result.
	 */
	async run<T>(task: () => Promise<T>): Promise<T> {
		this.running++;
		this.announce();
		try {
			return await task();
		} finally {
			this.running--;
			this.announce();
		}
	}

	/**
	 * @param listener - Called whenever a task starts or ends.
	 * @returns Stops the calls.
	 */
	onChange(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private announce(): void {
		for (const listener of this.listeners) listener();
	}
}
