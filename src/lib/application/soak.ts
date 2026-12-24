/**
 * @module How long the bed has been at its set temperature, whoever heated it: seen by the app, or
 * before that recorded by the printer's temperature history. Kept in memory only.
 */
import type { ClockPort } from './ports/clock-port.ts';
import type { BedSample, PrinterPort } from './ports/printer-port.ts';

/**
 * How far the reported bed temperature may sag. Klipper's PID settles within 1 °C
 * (`PID_SETTLE_DELTA`), bang-bang control switches back on 2 °C below the target (`max_delta`) and
 * the plate lags a little behind that.
 */
export const SOAK_MARGIN = 3;

const holds = ({ temperature, target }: BedSample, wanted: number): boolean =>
	target === wanted && temperature >= wanted - SOAK_MARGIN;

/** Ends the credit at the first status that could mean the bed cooled. */
export class SoakMemory {
	private at: { temperature: number; since: number } | undefined;
	private connected = false;
	private recalling: Promise<void> = Promise.resolve();
	private readonly listeners = new Set<() => void>();

	/** @param printer - Watched for as long as the app runs. */
	constructor(
		private readonly printer: PrinterPort,
		private readonly clock: ClockPort
	) {
		printer.onStatusChange(() => this.check());
		this.check();
	}

	/** @returns For how long the bed has been at `temperature`; `undefined` if it is not. */
	heldSeconds(temperature: number): number | undefined {
		if (this.at?.temperature !== temperature) return undefined;
		return Math.floor((this.clock.now() - this.at.since) / 1000);
	}

	/** @returns Resolves once the temperature history has been taken into account. */
	settled(): Promise<void> {
		return this.recalling;
	}

	/**
	 * @param listener - Called when the history added to what is known.
	 * @returns Stops the calls.
	 */
	onChange(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private check(): void {
		const connected = this.printer.connectionState === 'connected';
		const appeared = connected && !this.connected;
		this.connected = connected;
		// A disconnected printer reports no state at all.
		const { klippyState, bedTarget: target, bedTemperature = 0 } = this.printer.status();
		const hot =
			klippyState === 'ready' && !!target && holds({ temperature: bedTemperature, target }, target);
		if (!hot) this.at = undefined;
		else if (this.at?.temperature !== target)
			this.at = { temperature: target, since: this.clock.now() };
		if (appeared && this.at) this.recalling = this.recall(this.at);
	}

	/** Adds the time before the app was watching. A history that cannot be read adds nothing. */
	private async recall(at: { temperature: number; since: number }): Promise<void> {
		const history = await this.printer.bedHistory().catch(() => []);
		if (this.at !== at) return;
		const cooler = history.findLastIndex((sample) => !holds(sample, at.temperature));
		// One sample a second: n of them span n − 1 seconds.
		const seconds = history.length - cooler - 2;
		at.since = Math.min(at.since, this.clock.now() - seconds * 1000);
		for (const listener of this.listeners) listener();
	}
}
