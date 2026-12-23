/** @module Probing a list of bed positions, with heating, soaking, progress and abort. */
import { nozzlePositionFor } from '../domain/geometry.ts';
import type { Settings } from '../domain/settings.ts';
import type { Point } from '../domain/types.ts';
import { travelLimits } from './bed-reach.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import { runGcode } from './gcode.ts';
import { requirePrinterReady } from './guards.ts';

/** How a caller follows and interrupts a measurement. */
export interface MeasurementControl {
	/** Aborting stops after the current point. */
	signal?: AbortSignal;
	/** Receives a status line; `''` when the measurement is over. */
	onProgress?: (message: string) => void;
}

interface ProbeRun extends Required<Pick<MeasurementControl, 'onProgress'>> {
	label: string;
	startedAt: number;
	signal?: AbortSignal;
}

const HEATING_TIMEOUT_MS = 20 * 60_000;
const SOAK_TIMEOUT_MARGIN_MS = 60_000;
const PROBE_TIMEOUT_MS = 2 * 60_000;
const LIFT_AFTER_MEASURING = 5;
// Current and older Klipper wording of a probe result.
const PROBE_RESULT = /estimate contact at z=(-?[\d.]+)|probe at \S+ is z=(-?[\d.]+)/;

/**
 * Probes each point in order. All points are checked for reach before anything moves; the nozzle is
 * lifted and the bed switched off afterwards, also after a failure.
 *
 * @param context - Dependencies.
 * @param points - Positions in bed mm.
 * @param label - Name shown in progress messages.
 * @param control - Abort and progress.
 * @returns The probed height at each point.
 * @throws {@link NotReadyError} If the printer is not ready and homed.
 * @throws {@link OutOfReachError} If a point cannot be reached.
 * @throws {@link MeasurementError} If stopped, or a probe gives no result.
 */
export async function probePoints(
	context: AppContext,
	points: readonly Point[],
	label: string,
	{ signal, onProgress = () => {} }: MeasurementControl = {}
): Promise<number[]> {
	requirePrinterReady(context);
	const settings = context.store.state.settings;
	const limits = travelLimits(context);
	const targets = points.map((point) => nozzlePositionFor(settings, limits, point));
	return context.activity.run(async () => {
		const startedAt = context.clock.now();
		const heats = settings.measureTemperature > 0;
		onProgress(`${label}: starting`);
		try {
			if (heats) await heatAndSoak(context, settings, onProgress);
			return await probeTargets(context, settings, targets, {
				label,
				startedAt,
				signal,
				onProgress
			});
		} finally {
			await liftNozzle(context, settings);
			if (heats) await switchBedOff(context);
			onProgress('');
		}
	});
}

async function probeTargets(
	context: AppContext,
	settings: Settings,
	targets: readonly Point[],
	{ label, startedAt, signal, onProgress }: ProbeRun
): Promise<number[]> {
	const heights: number[] = [];
	for (const [i, target] of targets.entries()) {
		if (signal?.aborted) throw new MeasurementError('Stopped by user');
		heights.push(await probeAt(context, settings, target, i));
		const perPoint = (context.clock.now() - startedAt) / (i + 1);
		const minutesLeft = Math.ceil((perPoint * (targets.length - i - 1)) / 60_000);
		onProgress(`${label}: ${i + 1}/${targets.length}, about ${minutesLeft} min left`);
	}
	return heights;
}

async function heatAndSoak(
	context: AppContext,
	{ measureTemperature, soakSeconds }: Settings,
	onProgress: (message: string) => void
): Promise<void> {
	onProgress(`Heating bed to ${measureTemperature} °C`);
	await runGcode(context, `M190 S${measureTemperature}`, { timeoutMs: HEATING_TIMEOUT_MS });
	onProgress(`Soaking ${soakSeconds} s`);
	await runGcode(context, `G4 P${soakSeconds * 1000}`, {
		timeoutMs: soakSeconds * 1000 + SOAK_TIMEOUT_MARGIN_MS
	});
}

async function probeAt(
	context: AppContext,
	{ safeHeight, probeSamples }: Settings,
	[x, y]: Point,
	index: number
): Promise<number> {
	const output = await runGcode(
		context,
		`G90\nG1 Z${safeHeight} F900\nG1 X${x.toFixed(2)} Y${y.toFixed(2)} F6000\nPROBE SAMPLES=${probeSamples}`,
		{ timeoutMs: PROBE_TIMEOUT_MS }
	);
	const result = output.map((line) => line.match(PROBE_RESULT)).findLast(Boolean);
	if (!result) throw new MeasurementError(`No probe result at point ${index + 1}`);
	return Number(result[1] ?? result[2]);
}

const liftNozzle = (context: AppContext, { safeHeight }: Settings) =>
	runCleanup(context, `G1 Z${safeHeight + LIFT_AFTER_MEASURING} F900`);

const switchBedOff = (context: AppContext) => runCleanup(context, 'M140 S0');

/** Best effort: a failure here must not hide the error that ended the measurement. */
async function runCleanup(context: AppContext, script: string): Promise<void> {
	await runGcode(context, script).catch((error: Error) =>
		context.notices.notify(`ERROR: ${script} failed: ${error.message}`)
	);
}
