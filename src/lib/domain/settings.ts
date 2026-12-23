/** @module User settings: types, defaults and the rules for changing them. */
import { ValidationError } from './errors.ts';
import type { BedGeometry } from './geometry.ts';
import type { GridRequest } from './sampling.ts';
import { screwNameError, type Screw } from './screws.ts';

/** Every setting of a session. */
export interface Settings extends BedGeometry, GridRequest {
	/** Moonraker address as typed. */
	host: string;
	/** The bed size and position have been set, so axis limits no longer overwrite them. */
	geometryKnown: boolean;
	/** The probe offset has been set, so the printer config no longer overwrites it. */
	probeOffsetKnown: boolean;
	/** The screws have been set, so the printer config no longer overwrites them. */
	screwsKnown: boolean;
	/** Roll width. */
	tapeWidth: number;
	/** Starting guess of the tape height. */
	tapeHeight: number;
	/** Starting guess of the bridging length ℓ. */
	bridgingLength: number;
	maxLayers: number;
	/** How much a strip must improve flatness for the tape it uses; 0 ignores tape use. */
	tapeCost: number;
	/** Whether the plan may assume the screws remove tilt. */
	allowTilt: boolean;
	/** Strip length and position increment. */
	placementStep: number;
	probeSamples: number;
	/** Z height for travel moves while probing. */
	safeHeight: number;
	/** Bed temperature while measuring, 0 for off. */
	measureTemperature: number;
	soakSeconds: number;
	probeNoise: number;
	screws: Screw[];
	/** Millimetres per screw turn. */
	threadPitch: number;
	clockwiseRaises: boolean;
}

/** Settings of a brand new session. */
export const DEFAULT_SETTINGS: Readonly<Settings> = {
	host: '',
	geometryKnown: false,
	bedWidth: 235,
	bedDepth: 235,
	originX: 0,
	originY: 0,
	tapeWidth: 48,
	tapeHeight: 0.05,
	bridgingLength: 30,
	maxLayers: 4,
	// On simulated beds 10 costs at most about 0.002 mm RMS; from 50 on, flatness clearly suffers.
	tapeCost: 10,
	allowTilt: false,
	placementStep: 10,
	gridFromX: 0,
	gridToX: 0,
	gridFromY: 0,
	gridToY: 0,
	gridColumns: 12,
	gridRows: 12,
	probeSamples: 1,
	safeHeight: 5,
	measureTemperature: 0,
	soakSeconds: 300,
	probeNoise: 0.003,
	probeOffsetX: 0,
	probeOffsetY: 0,
	probeOffsetKnown: false,
	screws: [],
	screwsKnown: false,
	threadPitch: 0.5,
	clockwiseRaises: true
};

/** Settings that are meaningless unless above zero. */
export const POSITIVE_SETTINGS = [
	'bedWidth',
	'bedDepth',
	'tapeWidth',
	'bridgingLength',
	'placementStep',
	'threadPitch'
] as const satisfies readonly (keyof Settings)[];

/** Settings that may be zero but not less. */
export const NON_NEGATIVE_SETTINGS = ['tapeCost'] as const satisfies readonly (keyof Settings)[];

const GEOMETRY_KEYS: readonly (keyof Settings)[] = ['bedWidth', 'bedDepth', 'originX', 'originY'];
const PROBE_KEYS: readonly (keyof Settings)[] = ['probeOffsetX', 'probeOffsetY'];

/**
 * Applies a change and records which values no longer come from the printer.
 *
 * @param settings - Current settings.
 * @param patch - Values to change.
 * @returns New settings.
 * @throws {@link ValidationError} If a number is not finite, or not positive or negative where that is unusable, or a
 * screw name is unusable.
 * @example changeSettings(settings, { bedWidth: 220 }).geometryKnown // true
 */
export function changeSettings(settings: Settings, patch: Partial<Settings>): Settings {
	assertValidSettings(patch);
	const changes = Object.keys(patch) as (keyof Settings)[];
	return {
		...settings,
		...patch,
		...(changes.some((key) => GEOMETRY_KEYS.includes(key)) && { geometryKnown: true }),
		...(changes.some((key) => PROBE_KEYS.includes(key)) && { probeOffsetKnown: true }),
		...(changes.includes('screws') && { screwsKnown: true })
	};
}

function assertValidSettings(patch: Partial<Settings>): void {
	for (const [key, value] of Object.entries(patch))
		if (typeof value === 'number' && !Number.isFinite(value))
			throw new ValidationError(`Setting ${key} must be a number`);
	for (const key of POSITIVE_SETTINGS) {
		const value = patch[key];
		if (value !== undefined && !(value > 0))
			throw new ValidationError(`Setting ${key} must be above zero`);
	}
	for (const key of NON_NEGATIVE_SETTINGS)
		if ((patch[key] ?? 0) < 0) throw new ValidationError(`Setting ${key} must not be negative`);
	for (const screw of patch.screws ?? []) {
		const error = screwNameError(screw.name);
		if (error) throw new ValidationError(`Screw name: ${error}`);
	}
}
