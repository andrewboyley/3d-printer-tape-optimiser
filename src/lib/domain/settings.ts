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
	/** How much every piece to cut and stick must improve flatness on top; 0 ignores their number. */
	pieceCost: number;
	/** Whether the roll may be cut lengthwise into half-width strips. */
	allowHalfWidth: boolean;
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
	pieceCost: 0,
	allowHalfWidth: true,
	allowTilt: true,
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

type NumberSettingKey = {
	[K in keyof Settings]: Settings[K] extends number ? K : never;
}[keyof Settings];

/** What the user may enter for a numeric setting. */
export interface Limit {
	/** How messages name it. */
	name: string;
	min: number;
	max: number;
	integer?: boolean;
	unit?: string;
}

const mm = (name: string, min: number, max: number): Limit => ({ name, min, max, unit: ' mm' });
const count = (name: string, min: number, max: number): Limit => ({
	name,
	min,
	max,
	integer: true
});

/**
 * Generous bounds that refuse typing mistakes, not unusual printers. They apply to changes only:
 * session files are checked by {@link POSITIVE_SETTINGS} and {@link NON_NEGATIVE_SETTINGS}.
 */
export const LIMITS: Readonly<Record<NumberSettingKey, Limit>> = {
	bedWidth: mm('Bed width', 20, 1500),
	bedDepth: mm('Bed depth', 20, 1500),
	originX: mm('Printer X of the left edge', -1500, 1500),
	originY: mm('Printer Y of the front edge', -1500, 1500),
	tapeWidth: mm('Roll width', 5, 300),
	tapeHeight: mm('Tape thickness', 0.005, 1),
	bridgingLength: mm('Sheet bridging ℓ', 1, 500),
	maxLayers: count('Max layers', 1, 8),
	tapeCost: { name: 'Tape saving', min: 0, max: 1000 },
	pieceCost: { name: 'Price per piece', min: 0, max: 1000 },
	placementStep: mm('Placement step', 1, 100),
	gridFromX: mm('Grid X from', 0, 1500),
	gridToX: mm('Grid X to', 0, 1500),
	gridFromY: mm('Grid Y from', 0, 1500),
	gridToY: mm('Grid Y to', 0, 1500),
	gridColumns: count('Points X', 2, 100),
	gridRows: count('Points Y', 2, 100),
	probeSamples: count('Samples per point', 1, 20),
	safeHeight: mm('Safe height', 1, 200),
	measureTemperature: { name: 'Bed temperature', min: 0, max: 150, unit: ' °C' },
	soakSeconds: { name: 'Soak', min: 0, max: 14400, unit: ' s' },
	probeNoise: mm('Probe noise', 0, 1),
	probeOffsetX: mm('Probe offset X', -300, 300),
	probeOffsetY: mm('Probe offset Y', -300, 300),
	threadPitch: mm('Pitch', 0.05, 10)
};

/** @returns What is allowed, for a user who entered something else. */
export const limitMessage = ({ name, min, max, integer, unit = '' }: Limit): string =>
	`${name} must be a ${integer ? 'whole ' : ''}number from ${min} to ${max}${unit}`;

/** Settings a session file must have above zero. */
export const POSITIVE_SETTINGS = [
	'bedWidth',
	'bedDepth',
	'tapeWidth',
	'bridgingLength',
	'placementStep',
	'threadPitch'
] as const satisfies readonly (keyof Settings)[];

/** Settings a session file may have at zero but not less. */
export const NON_NEGATIVE_SETTINGS = [
	'tapeCost',
	'pieceCost'
] as const satisfies readonly (keyof Settings)[];

const GEOMETRY_KEYS: readonly (keyof Settings)[] = ['bedWidth', 'bedDepth', 'originX', 'originY'];
const PROBE_KEYS: readonly (keyof Settings)[] = ['probeOffsetX', 'probeOffsetY'];

/**
 * Applies a change and records which values no longer come from the printer.
 *
 * @param settings - Current settings.
 * @param patch - Values to change.
 * @returns New settings.
 * @throws {@link ValidationError} If a number is outside its {@link LIMITS} or a screw name is unusable.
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
	for (const [key, limit] of Object.entries(LIMITS) as [NumberSettingKey, Limit][]) {
		const value = patch[key];
		if (value === undefined) continue;
		const within = value >= limit.min && value <= limit.max;
		if (!within || (limit.integer && !Number.isInteger(value)))
			throw new ValidationError(limitMessage(limit));
	}
	for (const screw of patch.screws ?? []) {
		const error = screwNameError(screw.name);
		if (error) throw new ValidationError(`Screw name: ${error}`);
	}
}
