/**
 * @module What has to happen before the bed can be measured, and doing it: restart, heat and soak,
 * home, level the gantry. Nothing the user has not confirmed is ever done.
 */
import type { Settings } from '../domain/settings.ts';
import type { AppContext } from './context.ts';
import { MeasurementError, NotReadyError } from './errors.ts';
import { runGcode } from './gcode.ts';
import { printerBlocker } from './guards.ts';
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
const HOMING_TIMEOUT_MS = 5 * 60_000;
const LEVELLING_TIMEOUT_MS = 10 * 60_000;
/** The soak is sent in pieces this long, so that Stop does not have to wait it out. */
const SOAK_PIECE_SECONDS = 10;
const TIMEOUT_MARGIN_MS = 60_000;

const NOTHING_CONFIRMED: Preparation = {
	restart: false,
	heat: 'soak',
	temperature: 0,
	soakSeconds: 0,
	home: false,
	level: ''
};

/** Whether Klipper has stopped and a firmware restart is the way out. */
export const needsRestart = (klippyState: string | undefined): boolean =>
	klippyState === 'shutdown' || klippyState === 'error';

const printing = ({ printer }: AppContext): boolean =>
	['printing', 'paused'].includes(printer.status().printState ?? '');

/**
 * @param context - Dependencies.
 * @returns Why a command cannot run even after preparing the printer, or `''`.
 */
export function preparationBlocker(context: AppContext): string {
	const why = printerBlocker(context);
	const { klippyState } = context.printer.status();
	if (!why.startsWith('Klipper not ready') || !needsRestart(klippyState)) return why;
	if (printing(context)) return 'a print is active';
	return context.activity.isBusy ? 'busy' : '';
}

/**
 * Heating comes first: Klipper's Probe_Calibrate guide asks for probing tools to run once the
 * printer has been at temperature for some minutes, and homing and levelling probe too.
 *
 * @param context - Dependencies.
 * @returns What would have to be done now. A restart leaves the heaters off and nothing homed or
 * levelled.
 */
export function preparation({ printer, store, soak }: AppContext): Preparation {
	const { klippyState, homedAxes, gantry } = printer.status();
	const { measureTemperature: temperature, soakSeconds } = store.state.settings;
	const restart = needsRestart(klippyState);
	// Klipper in `error` may not have loaded the levelling section at all.
	const unknown = restart && (gantry === undefined || klippyState === 'error');
	return {
		restart,
		heat: !temperature
			? 'off'
			: !restart && soak.covers(temperature, soakSeconds)
				? 'soaked'
				: 'soak',
		temperature,
		soakSeconds,
		home: restart || homedAxes !== 'xyz',
		level: unknown ? 'if-configured' : gantry && (restart || !gantry.applied) ? gantry.command : ''
	};
}

function requireConfirmed(needed: Preparation, confirmed: Preparation): void {
	const extra = [
		needed.restart && !confirmed.restart && 'restart the firmware',
		needed.heat === 'soak' && confirmed.heat !== 'soak' && 'soak the bed',
		needed.home && !confirmed.home && 'home all axes',
		needed.level && !confirmed.level && 'level the gantry'
	].filter(Boolean);
	if (extra.length)
		throw new NotReadyError(
			`The printer now also needs to ${extra.join(' and ')}. Nothing was done: press the button again.`
		);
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
		if (printing(context)) throw new MeasurementError('A print is active');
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
	soak.forget();
	sequence.progress(`Heating bed to ${temperature} °C`);
	await sequence.step('Heating the bed', () =>
		sequence.send(`M190 S${temperature}`, HEATING_TIMEOUT_MS)
	);
	soak.begin(temperature);
	for (let left = soakSeconds; left > 0; left -= SOAK_PIECE_SECONDS) {
		const piece = Math.min(left, SOAK_PIECE_SECONDS);
		sequence.progress(`Soaking… ${left} s left`);
		await sequence.step('Soaking', () =>
			sequence.send(`G4 P${piece * 1000}`, piece * 1000 + TIMEOUT_MARGIN_MS)
		);
	}
	soak.complete(soakSeconds);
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
	if (needsRestart(context.printer.status().klippyState) || printing(context)) return;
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
	const why = preparationBlocker(context);
	if (why) throw new NotReadyError(why[0].toUpperCase() + why.slice(1));
	const confirmed = control.confirmed ?? NOTHING_CONFIRMED;
	const first = preparation(context);
	requireConfirmed(first, confirmed);
	const settings = () => context.store.state.settings;
	// Before the first await, so that a point out of reach fails with nothing sent.
	const early = first.restart ? undefined : measurement.plan(settings());
	const { onProgress } = control;
	const soaked =
		first.heat === 'soaked' ? `bed already soaked at ${first.temperature} °C, no soak needed` : '';
	const { halted } = context.activity;
	return context.activity.run(async () => {
		const sequence = startSequence(context, {
			...control,
			onProgress: (message) => onProgress?.(message && soaked ? `${message} · ${soaked}` : message)
		});
		let heats = false;
		let probing = false;
		let done = false;
		try {
			await catchUp(context);
			sequence.checkpoint();
			const now = preparation(context);
			requireConfirmed(now, confirmed);
			if (now.restart) await restart(context, sequence);
			const needed = preparation(context);
			requireConfirmed(needed, confirmed);
			const plan = early ?? measurement.plan(settings());
			heats = needed.heat !== 'off';
			if (needed.heat === 'soak') await heatAndSoak(context, needed, sequence);
			if (soaked) context.notices.notify(soaked);
			if (needed.home) await home(sequence);
			if (needed.level) await level(needed.level, sequence);
			probing = true;
			const result = await sequence.step('Probing', () => measurement.probe(plan, sequence));
			done = true;
			return result;
		} finally {
			// No move after EMERGENCY STOP, not even before Klipper has reported it.
			if (probing && !halted.aborted) await cleanUp(context, measurement.lift(settings()));
			if (heats && !done) {
				context.soak.forget();
				await cleanUp(context, 'M140 S0');
			}
			sequence.progress('');
		}
	});
}
