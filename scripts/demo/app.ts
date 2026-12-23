/**
 * @module The built app plus a pretend printer, both on 127.0.0.1 only: for recording the demo and for
 * taking the screenshots. No real printer is involved.
 */
import { preview } from 'vite';
import { FakeMoonraker } from '../../e2e/support/moonraker.ts';
import { createBed } from './bed.ts';
import { latticeGrid } from '../../src/lib/domain/sampling.ts';
import { replan } from '../../src/lib/domain/session/fitting.ts';
import { recordMeasurement } from '../../src/lib/domain/session/measurements.ts';
import { createSession } from '../../src/lib/domain/session/state.ts';
import { predictedRise } from '../../src/lib/domain/tape-model.ts';
import { TRUE_MODEL } from '../../src/lib/domain/testing/synthetic-bed.ts';
import type { Point, Rect } from '../../src/lib/domain/types.ts';

/**
 * A warped bed that gets "taped": from the second time a point is probed, the strips the app plans
 * from the first scan (with default settings) are under it.
 */
function tapingBed() {
	const probe = createBed();
	const bare = new Map<string, { point: Point; height: number }>();
	let tape: Rect[] | null = null;

	const plannedTape = (): Rect[] => {
		const probed = [...bare.values()];
		const xs = probed.map(({ point }) => point[0]);
		const ys = probed.map(({ point }) => point[1]);
		const grid = latticeGrid(
			{ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) },
			new Set(xs).size,
			new Set(ys).size
		);
		const heights = grid.points.map((point) => bare.get(point.join())!.height);
		const measurement = { ...grid, takenAt: 0, heights, bedTemperature: 0 };
		return replan(recordMeasurement(createSession(), 'grid', measurement).state).planned;
	};

	return (x: number, y: number): number => {
		const point: Point = [x, y];
		const first = bare.get(point.join());
		const height = probe(x, y);
		if (!first) {
			bare.set(point.join(), { point, height });
			return height;
		}
		tape ??= plannedTape();
		return height + predictedRise(tape, point, TRUE_MODEL);
	};
}

export async function startDemo({ appPort = 0, printerPort = 0, probeDelayMs = 0 } = {}) {
	const printer = await FakeMoonraker.start(printerPort);
	printer.surface = tapingBed();
	printer.probeDelayMs = probeDelayMs;
	const app = await preview({
		preview: { host: '127.0.0.1', port: appPort, strictPort: true }
	});
	return {
		url: app.resolvedUrls!.local[0],
		host: printer.host,
		close: async () => {
			await app.close();
			await printer.close();
		}
	};
}
