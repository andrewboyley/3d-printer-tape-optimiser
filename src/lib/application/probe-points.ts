/** @module Probing a list of nozzle positions, with progress and abort. */
import type { Settings } from '../domain/settings.ts';
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import type { Sequence } from './prepare.ts';

const PROBE_TIMEOUT_MS = 2 * 60_000;
const LIFT_AFTER_MEASURING = 5;
// Current and older Klipper wording of a probe result.
const PROBE_RESULT = /estimate contact at z=(-?[\d.]+)|probe at \S+ is z=(-?[\d.]+)/;

/** @returns The G-code that lifts the nozzle clear after measuring. */
export const liftNozzle = ({ safeHeight }: Settings): string =>
	`G1 Z${safeHeight + LIFT_AFTER_MEASURING} F900`;

/**
 * Probes each position in order. The printer is homed and the positions are within its reach.
 *
 * @param context - Dependencies.
 * @param targets - Nozzle positions.
 * @param sequence - The running command.
 * @returns The probed height at each position.
 * @throws {@link MeasurementError} If stopped, or a probe gives no result.
 */
export async function probePoints(
	context: AppContext,
	targets: readonly Point[],
	sequence: Sequence
): Promise<number[]> {
	const { settings } = context.store.state;
	const startedAt = context.clock.now();
	const heights: number[] = [];
	sequence.progress('Grid: starting');
	for (const [i, target] of targets.entries()) {
		sequence.checkpoint();
		heights.push(await probeAt(settings, target, i, sequence));
		const perPoint = (context.clock.now() - startedAt) / (i + 1);
		const minutesLeft = Math.ceil((perPoint * (targets.length - i - 1)) / 60_000);
		sequence.progress(`Grid: ${i + 1}/${targets.length}, about ${minutesLeft} min left`);
	}
	return heights;
}

async function probeAt(
	{ safeHeight, probeSamples }: Settings,
	[x, y]: Point,
	index: number,
	sequence: Sequence
): Promise<number> {
	const output = await sequence.send(
		`G90\nG1 Z${safeHeight} F900\nG1 X${x.toFixed(2)} Y${y.toFixed(2)} F6000\nPROBE SAMPLES=${probeSamples}`,
		PROBE_TIMEOUT_MS
	);
	const result = output.map((line) => line.match(PROBE_RESULT)).findLast(Boolean);
	if (!result) throw new MeasurementError(`No probe result at point ${index + 1}`);
	return Number(result[1] ?? result[2]);
}
