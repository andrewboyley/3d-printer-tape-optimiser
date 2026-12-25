/**
 * @module What has to happen before the bed can be measured, and doing it: restart, heat and soak,
 * home, level the gantry. Nothing the user has not confirmed is ever done.
 */
import type { Settings } from '../domain/settings.ts';
import type { AppContext } from './context.ts';
import { MeasurementError, NotReadyError } from './errors.ts';
import { runGcode } from './gcode.ts';
import {
	BUSY,
	isPrinting,
	printBlocker,
	PRINTING,
	printerBlocker,
	refuse,
	sentence,
	type Blocker
} from './guards.ts';
import { readPrinterConfig } from './read-printer-config.ts';

/** How a caller confirms, follows and interrupts a command. */
export interface CommandControl {
	/** What the user was told will happen; without it nothing restarts, homes or levels. */
	confirmed?: Preparation;
	/** Aborting stops before the next command or probe point. */
	signal?: AbortSignal;
	/** Receives a status line; `''` when the command is over. */
	onProgress?: (message: string) => void;
}

/** The steps needed now. */
export interface Preparation {
	restart: boolean;
	heat: 'off' | 'soak' | 'soaked';
	temperature: number;
	soakSeconds: number;
	/** How long the bed has already been at that temperature, 0 if it is not. */
	held: number;
	home: boolean;
	/** The levelling command, `'if-configured'` when Klipper cannot say yet, or `''`. */
	level: string;
}

/** A running command that can be stopped between its steps. */
export interface Sequence {
	progress(message: string): void;
	/** @throws {@link MeasurementError} Once stopped. */
	checkpoint(): void;
	/**
	 * Runs one named step; a failure says which one, with Klipper's message.
	 *
	 * @param what - E.g. `Homing`.
	 * @param work - The step.
	 */
	step<T>(what: string, work: () => Promise<T>): Promise<T>;
	send(script: string, timeoutMs?: number): Promise<string[]>;
	/** Aborted by Stop or EMERGENCY STOP. */
	signal: AbortSignal;
	/** When the command began, for the time estimate. */
	startedAt: number;
}

const HEATING_TIMEOUT_MS = 20 * 60_000;
export const HOMING_TIMEOUT_MS = 5 * 60_000;
const LEVELLING_TIMEOUT_MS = 10 * 60_000;
/** The soak is sent in pieces this long, so that Stop does not have to wait it out. */
const SOAK_PIECE_SECONDS = 10;
const TIMEOUT_MARGIN_MS = 60_000;

/** The steps a user can be asked about. */
type Steps = Pick<Preparation, 'restart' | 'heat' | 'home' | 'level'> & { soakLeft: number };

/** A command without a dialog may heat, as measuring always did, but not restart or move. */
const NOTHING_CONFIRMED: Steps = {
	restart: false,
	heat: 'soak',
	soakLeft: Infinity,
	home: false,
	level: ''
};

/** Seconds of soak still to go. */
export const soakLeft = ({
	soakSeconds,
	held
}: Pick<Preparation, 'soakSeconds' | 'held'>): number => Math.max(0, soakSeconds - held);

/** Whether Klipper has stopped and a firmware restart is the way out. */
export const needsRestart = (klippyState: string | undefined): boolean =>
	klippyState === 'shutdown' || klippyState === 'error';

/**
 * @param context - Dependencies.
 * @returns Why a command cannot run even after preparing the printer, or `null`.
 */
export function preparationBlocker(context: AppContext): Blocker | null {
	const why = printerBlocker(context);
	const { klippyState } = context.printer.status();
	if (why?.code !== 'klipper-not-ready' || !needsRestart(klippyState)) return why;
	if (isPrinting(context)) return PRINTING;
	return context.activity.isBusy ? BUSY : null;
}

/** @returns That the bed needs no soak, and why. */
export function soakedText({ temperature, held }: Preparation): string {
	const time = held < 120 ? `${held} s` : `${Math.floor(held / 60)} min`;
	return `has been at ${temperature} °C for ${time}, no soak needed`;
}

/**
 * Heating comes first: Klipper's Probe_Calibrate guide asks for probing tools to run once the
 * printer has been at temperature for some minutes, and homing and levelling probe too.
 *
 * @param context - Dependencies.
 * @returns What would have to be done now. A restart leaves the heaters off and nothing homed or
 * levelled.
 */
export function preparation(context: AppContext): Preparation {
	const { klippyState, homedAxes } = context.printer.status();
	const { measureTemperature: temperature, soakSeconds } = context.store.state.settings;
	const restart = needsRestart(klippyState);
	const held = temperature ? context.soak.heldSeconds(temperature) : undefined;
	const soaked = held !== undefined && held >= soakSeconds;
	return {
		restart,
		heat: !temperature ? 'off' : soaked ? 'soaked' : 'soak',
		temperature,
		soakSeconds,
		held: held ?? 0,
		home: restart || homedAxes !== 'xyz',
		level: levelling(context, restart)
	};
}

function levelling({ printer }: AppContext, restart: boolean): string {
	const { klippyState, gantry } = printer.status();
	// Klipper in `error` may not have loaded the levelling section at all.
	if (restart && (gantry === undefined || klippyState === 'error')) return 'if-configured';
	return gantry && (restart || !gantry.applied) ? gantry.command : '';
}

/**
 * @param done - What the command has done so far, for the message.
 * @returns What has to be done now.
 * @throws {@link NotReadyError} If that is more than the user was told.
 */
function confirmedPreparation(
	context: AppContext,
	confirmed: Steps,
	done = 'Nothing was done'
): Preparation {
	const needed = preparation(context);
	const extra = [
		needed.restart && !confirmed.restart && 'restart the firmware',
		// Time only shortens a soak, so more of it means the bed cooled.
		needed.heat === 'soak' &&
			(confirmed.heat !== 'soak' || soakLeft(needed) > confirmed.soakLeft) &&
			'soak the bed',
		needed.home && !confirmed.home && 'home all axes',
		needed.level && !confirmed.level && 'level the gantry'
	].filter(Boolean);
	if (extra.length)
		throw new NotReadyError(
			`${done}. The printer now also needs to ${extra.join(' and ')}: press the button again.`
		);
	return needed;
}

/**
 * @param context - Dependencies.
 * @param control - Abort and progress.
 * @returns The handle the steps of one command share.
 */
export function startSequence(
	context: AppContext,
	{ signal, onProgress = () => {} }: CommandControl
): Sequence {
	const { halted } = context.activity;
	const stopped = signal ? AbortSignal.any([signal, halted]) : halted;
	const checkpoint = () => {
		const print = printBlocker(context);
		if (print) throw new MeasurementError(sentence(print));
		if (halted.aborted) throw new MeasurementError('Stopped by EMERGENCY STOP');
		if (signal?.aborted) throw new MeasurementError('Stopped by user');
	};
	/** Klipper finishes `M190` without an error when it shuts down, so the state is checked too. */
	const requireRunning = () => {
		const { klippyState, klippyMessage } = context.printer.status();
		if (context.printer.connectionState !== 'connected')
			throw new MeasurementError('The connection to the printer was lost');
		if (klippyState !== 'ready') throw new MeasurementError(klippyMessage || `${klippyState}`);
	};
	return {
		signal: stopped,
		startedAt: context.clock.now(),
		progress: onProgress,
		checkpoint,
		async step(what, work) {
			checkpoint();
			try {
				const result = await work();
				requireRunning();
				checkpoint();
				return result;
			} catch (error) {
				checkpoint();
				throw new MeasurementError(`${what} failed: ${(error as Error).message}`);
			}
		},
		send: (script, timeoutMs) => runGcode(context, script, { timeoutMs })
	};
}

/**
 * Runs a command as the one thing the app is doing, and clears its progress line afterwards.
 *
 * @param context - Dependencies.
 * @param control - Abort and progress.
 * @param work - The command.
 */
export const runSequence = <T>(
	context: AppContext,
	control: CommandControl,
	work: (sequence: Sequence) => Promise<T>
): Promise<T> =>
	context.activity.run(async () => {
		const sequence = startSequence(context, control);
		try {
			return await work(sequence);
		} finally {
			sequence.progress('');
		}
	});

/**
 * `confirm()` holds back the status messages that arrived while it was open. A round trip lets them
 * in first, so that what follows is decided on the printer as it is now.
 */
export const catchUp = ({ printer }: AppContext): Promise<unknown> =>
	// A Klipper that cannot answer has nothing newer to say.
	printer.queryObjects({ webhooks: ['state'] }).catch(() => undefined);

/**
 * Restarts Klipper's firmware and waits until it is ready.
 *
 * @param context - Dependencies.
 * @param sequence - The running command.
 */
export async function restart(context: AppContext, sequence: Sequence): Promise<void> {
	sequence.progress('Restarting firmware…');
	context.notices.notify('> FIRMWARE_RESTART');
	await sequence.step('Restarting the firmware', () =>
		context.printer.restartFirmware(sequence.signal)
	);
	// The configuration may not have been readable while Klipper was down.
	await readPrinterConfig(context).catch((error: Error) =>
		context.notices.notify(`setup failed: ${error.message}`)
	);
}

/** Homes all axes. */
export async function home(sequence: Sequence): Promise<void> {
	sequence.progress('Homing…');
	await sequence.step('Homing', () => sequence.send('G28', HOMING_TIMEOUT_MS));
}

async function heatAndSoak(
	{ soak }: AppContext,
	{ temperature, soakSeconds }: Preparation,
	sequence: Sequence
): Promise<void> {
	sequence.progress(`Heating bed to ${temperature} °C`);
	await sequence.step('Heating the bed', () =>
		sequence.send(`M190 S${temperature}`, HEATING_TIMEOUT_MS)
	);
	const held = soak.heldSeconds(temperature) ?? 0;
	for (let left = soakLeft({ soakSeconds, held }); left > 0; left -= SOAK_PIECE_SECONDS) {
		const piece = Math.min(left, SOAK_PIECE_SECONDS);
		sequence.progress(`Soaking… ${left} s left`);
		await sequence.step('Soaking', () =>
			sequence.send(`G4 P${piece * 1000}`, piece * 1000 + TIMEOUT_MARGIN_MS)
		);
	}
}

/** `G28 Z` afterwards because levelling moves the Z motors apart from the homed height. */
async function level(command: string, sequence: Sequence): Promise<void> {
	sequence.progress('Levelling the gantry…');
	await sequence.step('Levelling the gantry', () => sequence.send(command, LEVELLING_TIMEOUT_MS));
	sequence.progress('Homing Z…');
	await sequence.step('Homing', () => sequence.send('G28 Z', HOMING_TIMEOUT_MS));
}

/** Best effort: a failure here must not hide the error that ended the command. */
async function cleanUp(context: AppContext, script: string): Promise<void> {
	// A stopped Klipper has switched its heaters off; a print's bed and nozzle are not ours.
	if (needsRestart(context.printer.status().klippyState) || isPrinting(context)) return;
	await runGcode(context, script).catch((error: Error) =>
		context.notices.notify(`ERROR: ${script.replace(/\n/g, ' | ')} failed: ${error.message}`)
	);
}

/** What a measurement does once the printer is ready for it. */
export interface Measurement<Plan, Result> {
	/** Checked before anything heats or moves. */
	plan(settings: Settings): Plan;
	/** Moves the nozzle; lifts it itself if it needs to. */
	probe(plan: Plan, sequence: Sequence): Promise<Result>;
	/** Sent after probing, also after a failure. */
	lift(settings: Settings): string;
}

/** A heater left on by a command that failed or was stopped would go unnoticed. */
async function bedOffOnFailure<T>(context: AppContext, work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		await cleanUp(context, 'M140 S0');
		throw error;
	}
}

/**
 * Prepares the printer as far as needed and measures. The bed stays hot after success, so that the
 * next measurement can skip the soak, and is switched off after a failure or a stop.
 *
 * @param context - Dependencies.
 * @param control - Confirmation, abort and progress.
 * @param measurement - What to measure.
 * @returns The result of the probing.
 * @throws {@link NotReadyError} If the printer cannot be prepared, or needs more than confirmed.
 * @throws {@link MeasurementError} If stopped, or a step fails.
 */
export async function measurePrepared<Plan, Result>(
	context: AppContext,
	control: CommandControl,
	measurement: Measurement<Plan, Result>
): Promise<Result> {
	refuse(preparationBlocker(context));
	const told = control.confirmed;
	const confirmed = told ? { ...told, soakLeft: soakLeft(told) } : NOTHING_CONFIRMED;
	// Refused here, before anything is shown or asked of the printer.
	confirmedPreparation(context, confirmed);
	/** Said with every progress line once the soak turns out to be unnecessary. */
	let soaked = '';
	const onProgress = (message: string) =>
		control.onProgress?.(message && soaked ? `${message} · ${soaked}` : message);
	const { halted } = context.activity;

	return runSequence(context, { ...control, onProgress }, async (sequence) => {
		await catchUp(context);
		await context.soak.settled();
		sequence.checkpoint();
		let needed = confirmedPreparation(context, confirmed);
		if (needed.restart) {
			await restart(context, sequence);
			needed = confirmedPreparation(context, confirmed, 'The firmware was restarted');
		}
		// Throws for a point out of reach, before anything is heated or moved.
		const plan = measurement.plan(context.store.state.settings);
		if (needed.heat === 'soaked' && needed.soakSeconds) soaked = `bed ${soakedText(needed)}`;

		const prepareAndProbe = async () => {
			if (needed.heat === 'soak') await heatAndSoak(context, needed, sequence);
			if (soaked) context.notices.notify(soaked);
			if (needed.home) await home(sequence);
			if (needed.level) await level(needed.level, sequence);
			try {
				return await sequence.step('Probing', () => measurement.probe(plan, sequence));
			} finally {
				// No move after EMERGENCY STOP, not even before Klipper has reported it.
				if (!halted.aborted) await cleanUp(context, measurement.lift(context.store.state.settings));
			}
		};
		return needed.heat === 'off' ? prepareAndProbe() : bedOffOnFailure(context, prepareAndProbe);
	});
}
