/** @module Deterministic {@link ClockPort}. */
import type { ClockPort } from '../application/ports/clock-port.ts';

/** A clock that only moves when told to. */
export class FixedClock implements ClockPort {
	/** @param time - Epoch milliseconds. */
	constructor(private time = 0) {}

	now(): number {
		return this.time;
	}

	/** @param milliseconds - How far to move forward. */
	advance(milliseconds: number): void {
		this.time += milliseconds;
	}
}
