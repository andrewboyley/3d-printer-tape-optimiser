/** @module Errors raised by use cases. */
import { TapePlannerError } from '../domain/errors.ts';

/** The printer or the app cannot take this command now. */
export class NotReadyError extends TapePlannerError {}

/** A measurement or printer readout failed or gave nothing usable. */
export class MeasurementError extends TapePlannerError {}
