/** @module Translation between Klipper's status objects and {@link PrinterStatus}. */
import type { PrinterStatus } from '../application/ports/printer-port.ts';

/** Klipper objects the application follows. */
export const SUBSCRIBED_OBJECTS: Record<string, string[]> = {
	webhooks: ['state', 'state_message'],
	toolhead: ['homed_axes', 'position', 'axis_minimum', 'axis_maximum'],
	heater_bed: ['temperature', 'target'],
	print_stats: ['state'],
	idle_timeout: ['state']
};

/** Accumulated status objects, keyed by object name. */
export type KlipperObjects = Record<string, Record<string, unknown> | undefined>;

/**
 * @param current - Objects known so far.
 * @param update - A full or partial update.
 * @returns The merged objects; fields absent from the update are kept.
 */
export function mergeObjects(current: KlipperObjects, update: unknown): KlipperObjects {
	const merged = { ...current };
	for (const [name, fields] of Object.entries((update ?? {}) as KlipperObjects))
		merged[name] = { ...merged[name], ...fields };
	return merged;
}

/**
 * @param objects - Klipper objects.
 * @returns The application's view of them; unreported fields stay absent.
 */
export function toPrinterStatus(objects: KlipperObjects): PrinterStatus {
	const { webhooks, toolhead, heater_bed: bed, print_stats: job, idle_timeout: idle } = objects;
	const fields = {
		klippyState: webhooks?.state,
		klippyMessage: webhooks?.state_message,
		printState: job?.state,
		homedAxes: toolhead?.homed_axes,
		position: toolhead?.position,
		axisMinimum: toolhead?.axis_minimum,
		axisMaximum: toolhead?.axis_maximum,
		bedTemperature: bed?.temperature,
		bedTarget: bed?.target,
		idleState: idle?.state
	};
	return Object.fromEntries(
		Object.entries(fields).filter(([, value]) => value !== undefined)
	) as PrinterStatus;
}
