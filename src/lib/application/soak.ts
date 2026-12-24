/** @module Whether the bed has stayed hot since a completed soak. Kept in memory only. */
import type { PrinterPort } from './ports/printer-port.ts';

/**
 * How far the reported bed temperature may sag. Klipper's PID settles within 1 °C
 * (`PID_SETTLE_DELTA`), bang-bang control switches back on 2 °C below the target (`max_delta`) and
 * the plate lags a little behind that.
 */
export const SOAK_MARGIN = 3;

/** Forgets the soak at the first status that could mean the bed cooled. */
export class SoakMemory {
	private held: { temperature: number; seconds?: number; seen: boolean } | undefined;

	/** @param printer - Watched for as long as the app runs. */
	constructor(private readonly printer: PrinterPort) {
		printer.onStatusChange(() => this.check());
	}

	/** A soak starts: the bed has reached `temperature`. */
	begin(temperature: number): void {
		this.held = { temperature, seen: false };
		this.check();
	}

	/** The soak begun last ran for all of `seconds`. */
	complete(seconds: number): void {
		if (this.held?.seen) this.held.seconds = seconds;
		else this.forget();
	}

	forget(): void {
		this.held = undefined;
	}

	/** @returns Whether a soak of at least `seconds` at `temperature` still counts. */
	covers(temperature: number, seconds: number): boolean {
		const { held } = this;
		return (
			!!held &&
			held.temperature === temperature &&
			held.seconds !== undefined &&
			held.seconds >= seconds &&
			this.isHot(temperature)
		);
	}

	private isHot(temperature: number): boolean {
		const { klippyState, bedTarget, bedTemperature = 0 } = this.printer.status();
		return (
			klippyState === 'ready' &&
			bedTarget === temperature &&
			bedTemperature >= temperature - SOAK_MARGIN
		);
	}

	private check(): void {
		const { held, printer } = this;
		if (!held) return;
		if (printer.connectionState !== 'connected' || printer.status().klippyState !== 'ready')
			this.forget();
		// A status can trail the command that set the target, so only a lost hot state counts.
		else if (this.isHot(held.temperature)) held.seen = true;
		else if (held.seen) this.forget();
	}
}
