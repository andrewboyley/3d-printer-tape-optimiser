/** @module An application wired to fakes, with a fake printer that probes the synthetic bed. */
import { tapedHeights } from '../../domain/testing/synthetic-bed.ts';
import { FakePrinter } from '../../infrastructure/fake-printer.ts';
import { FixedClock } from '../../infrastructure/fixed-clock.ts';
import { inlinePlanner } from '../../infrastructure/inline-planner.ts';
import { MemoryStorage } from '../../infrastructure/memory-storage.ts';
import { createAppContext } from '../context.ts';

/**
 * @param storage - Saved session to start from.
 * @param capabilities - What the build allows.
 * @returns The context, its fakes and the log.
 */
export function createHarness(
	storage = new MemoryStorage(),
	capabilities = { printerControl: true }
) {
	const printer = new FakePrinter();
	const clock = new FixedClock();
	const log: string[] = [];
	const context = createAppContext({
		printer,
		storage,
		clock,
		planner: inlinePlanner,
		capabilities,
		notices: { notify: (message) => log.push(message) }
	});
	printer.respond = (script) => {
		const move = script.match(/G1 X(-?[\d.]+) Y(-?[\d.]+)[^\n]*\nPROBE/);
		if (!move) return [];
		const { originX, originY, probeOffsetX, probeOffsetY } = context.store.state.settings;
		const point = [
			Number(move[1]) + probeOffsetX - originX,
			Number(move[2]) + probeOffsetY - originY
		] as const;
		const [z] = tapedHeights([point], context.store.state.placed);
		return [`// probe at 1.000,1.000 is z=${z.toFixed(6)}`];
	};
	return { context, printer, storage, clock, log };
}
