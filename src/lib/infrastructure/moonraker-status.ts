/** @module Translation between Klipper's status objects and {@link PrinterStatus}. */
import type { PrinterStatus } from '../application/ports/printer-port.ts';

/** Klipper objects the application follows. */
export const SUBSCRIBED_OBJECTS: Record<string, string[]> = {
	webhooks: ['state', 'state_message'],
	toolhead: ['homed_axes', 'position', 'axis_minimum', 'axis_maximum'],
	heater_bed: ['temperature', 'target'],
	print_stats: ['state'],
	idle_timeout: ['state'],
	// Klipper answers `null` fields for objects the config does not define.
	quad_gantry_level: ['applied'],
	z_tilt: ['applied'],
	bed_mesh: ['profile_name', 'mesh_min', 'mesh_max', 'probed_matrix', 'profiles']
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

function toGantry({ quad_gantry_level: quad, z_tilt: tilt }: KlipperObjects) {
	if (!quad && !tilt) return undefined;
	if (typeof quad?.applied === 'boolean')
		return { command: 'QUAD_GANTRY_LEVEL' as const, applied: quad.applied };
	if (typeof tilt?.applied === 'boolean')
		return { command: 'Z_TILT_ADJUST' as const, applied: tilt.applied };
	return null;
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
		idleState: idle?.state,
		gantry: toGantry(objects),
		bedMesh: typeof objects.bed_mesh?.profile_name === 'string' ? objects.bed_mesh : undefined
	};
	return Object.fromEntries(
		Object.entries(fields).filter(([, value]) => value !== undefined)
	) as PrinterStatus;
}
