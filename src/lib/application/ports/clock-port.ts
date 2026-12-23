/** @module Time, injected so that use cases are deterministic in tests. */

/** A clock. */
export interface ClockPort {
	/** @returns Epoch milliseconds. */
	now(): number;
}
