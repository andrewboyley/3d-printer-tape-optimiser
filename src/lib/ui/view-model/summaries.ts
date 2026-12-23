/** @module One-line summaries shown on collapsed cards, and the grid estimate. */
import { THREAD_PITCHES } from '../../domain/screws.ts';
import type { SessionState } from '../../domain/session/state.ts';
import type { Settings } from '../../domain/settings.ts';

const SECONDS_PER_POINT = 3.3;

/** @returns The thread name of a pitch, if it is a usual one below M6. */
export const threadName = (pitch: number): string | undefined =>
	['M3', 'M4', 'M5'].find((name) => THREAD_PITCHES[name] === pitch);

/** @returns Summary of the printer and bed card. */
export const bedSummary = (s: Settings): string =>
	`${s.bedWidth} × ${s.bedDepth} mm · probe ${s.probeOffsetX}, ${s.probeOffsetY} · ${s.screws.length} screw(s) · ${threadName(s.threadPitch) ?? `${s.threadPitch} mm pitch`}, CW ${s.clockwiseRaises ? 'raises' : 'lowers'}`;

const heating = (s: Settings): string =>
	s.measureTemperature > 0 ? `bed ${s.measureTemperature} °C, soak ${s.soakSeconds} s` : 'bed off';

/** @returns Summary of the grid settings. */
export const gridSummary = (s: Settings): string =>
	`${s.gridColumns}×${s.gridRows} points · ${s.probeSamples} sample(s) · ${heating(s)}`;

/** The named values of the tape saving setting. */
export const TAPE_SAVINGS = [
	{ cost: 0, name: 'Flattest', hint: 'Ignores how much tape it takes.' },
	{ cost: 10, name: 'Balanced', hint: 'Saves some tape, almost as flat.' },
	{ cost: 30, name: 'Less tape', hint: 'Saves more, a bit less flat.' },
	{ cost: 100, name: 'Least tape', hint: 'Only strips that help a lot; clearly less flat.' }
] as const;

/** @returns The name of a tape saving, also of one that has none. */
export const tapeSavingName = (cost: number): string =>
	TAPE_SAVINGS.find((choice) => choice.cost === cost)?.name ?? `Custom (${cost})`;

/** @returns Summary of the tape settings. */
export const tapeSummary = (s: Settings): string =>
	`${s.tapeWidth} mm roll · ${s.tapeHeight} mm · ℓ ${s.bridgingLength} mm · max ${s.maxLayers} layers · tape saving: ${tapeSavingName(s.tapeCost).toLowerCase()} · tilt ${s.allowTilt ? 'on' : 'off'}`;

/** @returns Summary of the session card. */
export const sessionSummary = (state: SessionState): string =>
	`${state.measurements.length} measurement(s) · ${state.placed.length} placed · ${state.planned.length} planned`;

/**
 * @param points - Points of the planned grid.
 * @param s - Settings.
 * @returns How long measuring it takes.
 */
export const gridEstimate = (points: number, s: Settings): string =>
	`${points} points, about ${Math.ceil((points * SECONDS_PER_POINT) / 60)} min` +
	(s.measureTemperature > 0 ? ` + heating and ${s.soakSeconds} s soak` : ' (bed off)');

/** @returns The question asked before a reset. */
export const resetQuestion = (state: SessionState): string =>
	`Reset deletes from this browser:\n• ${state.measurements.length} measurement(s), ${state.rounds.length} fit round(s) and the line scan\n• ${state.placed.length} placed and ${state.planned.length} planned piece(s)\n• all settings, including printer address, bed geometry and ${state.settings.screws.length} screw(s)\n\nExport first if you want to keep them. Reset?`;
