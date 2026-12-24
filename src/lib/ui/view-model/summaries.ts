/** @module One-line summaries shown on collapsed cards, and the grid estimate. */
import { soakLeft, type Preparation } from '../../application/prepare.ts';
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

/** @returns Summary of the grid settings. */
export const gridSummary = (s: Settings): string =>
	`${s.gridColumns}×${s.gridRows} points · ${s.probeSamples} sample(s)`;

/** The named values of the tape saving setting, each a price of tape and a price per piece. */
export const TAPE_SAVINGS = [
	{ tapeCost: 0, pieceCost: 0, name: 'Flattest', hint: 'Ignores how much tape it takes.' },
	{ tapeCost: 10, pieceCost: 0, name: 'Balanced', hint: 'Saves some tape, almost as flat.' },
	{ tapeCost: 30, pieceCost: 0, name: 'Less tape', hint: 'Saves more, a bit less flat.' },
	{
		tapeCost: 100,
		pieceCost: 0,
		name: 'Least tape',
		hint: 'Only strips that help a lot; clearly less flat.'
	},
	{
		tapeCost: 10,
		pieceCost: 5,
		name: 'Fewest pieces',
		hint: 'About half as many pieces to cut and stick; about 0.004 mm RMS less flat.'
	}
] as const;

type Prices = Pick<Settings, 'tapeCost' | 'pieceCost'>;

/** @returns Whether two settings ask for the same tape saving. */
export const samePrices = (a: Prices, b: Prices): boolean =>
	a.tapeCost === b.tapeCost && a.pieceCost === b.pieceCost;

/** @returns The name of a tape saving, also of one that has none. */
export const tapeSavingName = (prices: Prices): string =>
	TAPE_SAVINGS.find((choice) => samePrices(choice, prices))?.name ??
	`Custom (${prices.tapeCost}${prices.pieceCost ? `, ${prices.pieceCost} per piece` : ''})`;

/** @returns Summary of the tape settings. */
export const tapeSummary = (s: Settings): string =>
	`${s.tapeWidth} mm roll${s.allowHalfWidth ? '' : ', full width only'} · ${s.tapeHeight} mm · ℓ ${s.bridgingLength} mm · max ${s.maxLayers} layers · tape saving: ${tapeSavingName(s).toLowerCase()} · tilt ${s.allowTilt ? 'on' : 'off'}`;

/** @returns Summary of the session card. */
export const sessionSummary = (state: SessionState): string =>
	`${state.measurements.length} measurement(s) · ${state.placed.length} placed · ${state.planned.length} planned`;

/**
 * @param points - How many would be probed.
 * @param preparation - The bed temperature, the soak and how much of it is done.
 * @returns How long measuring takes.
 */
export function gridEstimate(
	points: number,
	preparation: Pick<Preparation, 'temperature' | 'soakSeconds' | 'held'>
): string {
	const probing = `${points} points, about ${Math.ceil((points * SECONDS_PER_POINT) / 60)} min`;
	const { temperature, soakSeconds, held } = preparation;
	if (!temperature) return `${probing} (bed off)`;
	if (soakSeconds && held >= soakSeconds) return `${probing}, bed already soaked`;
	return `${probing} + heating and ${soakLeft(preparation)} s soak`;
}

const stripCount = (pieces: readonly { number: number }[]): number =>
	new Set(pieces.map((piece) => piece.number)).size;

/**
 * @param unmarked - Pieces that go back into the plan.
 * @param measured - Placed pieces that stay.
 * @returns The question asked before all marks are taken back.
 */
export const unmarkQuestion = (
	unmarked: readonly { number: number }[],
	measured: readonly { number: number }[]
): string =>
	`Unmark ${stripCount(unmarked)} placed strip(s)? They go back into the plan with their numbers. Mesh, plan and settings stay.` +
	(measured.length
		? `\n\n${stripCount(measured)} measured strip(s) stay: they are part of the measured shape.`
		: '');

/** @returns The question asked before starting over. */
export const startOverQuestion = (state: SessionState): string =>
	`Start over deletes:\n• ${state.measurements.length} measurement(s) and the plan\n• ${stripCount(state.placed)} placed strip(s)\n• fit results\nIt keeps all settings (bed, printer, screws, tape, tape saving).\n\nPeel off any tape still on the bed, or it will count as part of the bed.\nTo keep a copy, cancel and use Export session first.\n\nStart over?`;

/**
 * @param example - Whether the mesh about to be recorded is the example.
 * @returns The question asked when the example and real data would replace each other.
 */
export const exampleSwitchQuestion = (state: SessionState, example: boolean): string =>
	example
		? `The example replaces your data: ${state.measurements.length} measurement(s) and ${stripCount(state.placed)} placed strip(s) are deleted. Settings stay.\nTo keep a copy, cancel and use Export session first.\n\nContinue?`
		: `${stripCount(state.placed)} strip(s) marked on the example are deleted before your bed is recorded. Peel off any tape still on the bed.\n\nContinue?`;

/** @returns The question asked before everything is reset. */
export const resetQuestion = (state: SessionState): string =>
	`Reset everything deletes from this browser:\n• ${state.measurements.length} measurement(s) and ${state.rounds.length} fit round(s)\n• ${state.placed.length} placed and ${state.planned.length} planned piece(s)\n• all settings, including printer address, bed geometry and ${state.settings.screws.length} screw(s)\n\nTo keep your settings, cancel and use Start over. Export session saves a copy.\n\nReset everything?`;
