/** @module Typed errors raised by the domain. Messages are written for the person at the printer. */

/** Base class of every error this application raises on purpose. */
export class TapePlannerError extends Error {
	/** @param message - Explanation shown to the user. */
	constructor(message: string) {
		super(message);
		this.name = new.target.name;
	}
}

/** A value or action the domain rules do not allow. */
export class ValidationError extends TapePlannerError {}

/** Text that is not a readable tape session file. */
export class SessionFormatError extends TapePlannerError {}

/** A position the printer cannot move to. */
export class OutOfReachError extends TapePlannerError {}

/** A file without a readable Klipper bed mesh. */
export class MeshFileError extends TapePlannerError {}
