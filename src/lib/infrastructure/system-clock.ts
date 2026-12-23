/** @module {@link ClockPort} on the system time. */
import type { ClockPort } from '../application/ports/clock-port.ts';

/** The computer's clock. */
export class SystemClock implements ClockPort {
	now(): number {
		return Date.now();
	}
}
