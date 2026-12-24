/** @module An application wired to fakes, with a fake printer that probes the synthetic bed. */
import { tapedHeights } from '../../domain/testing/synthetic-bed.ts';
import { FakePrinter } from '../../infrastructure/fake-printer.ts';
import { FixedClock } from '../../infrastructure/fixed-clock.ts';
import { inlinePlanner } from '../../infrastructure/inline-planner.ts';
import { MemoryStorage } from '../../infrastructure/memory-storage.ts';
import { createAppContext, type AppContext } from '../context.ts';
import { readKlipperMeshText } from '../import-klipper-mesh.ts';
import { importMesh, previewMesh } from '../import-mesh-text.ts';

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
		// A dwell takes its time.
		const dwell = script.match(/^G4 P(\d+)/);
		if (dwell) clock.advance(Number(dwell[1]));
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

/** What the user does with a Klipper mesh: load it into the box, say how hot the bed was, read it. */
export async function useKlipperMesh(
	context: AppContext,
	bedTemperature: number,
	saved?: string
): Promise<void> {
	const text = await readKlipperMeshText(context, saved);
	importMesh(context, previewMesh(context, text), { bedTemperature });
}
