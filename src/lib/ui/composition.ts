/** @module Composition root: the only place that knows which adapters the application runs on. */
import { createAppContext } from '../application/context.ts';
import { LocalStorageAdapter } from '../infrastructure/local-storage-adapter.ts';
import { MoonrakerPrinter } from '../infrastructure/moonraker-printer.ts';
import { SystemClock } from '../infrastructure/system-clock.ts';
import { WorkerPlanner } from '../infrastructure/worker-planner.ts';
import { HOSTED } from './hosted.ts';
import { AppState } from './state/app-state.svelte.ts';
import { LogBook } from './state/log-book.svelte.ts';
import { MapState } from './state/map-state.svelte.ts';
import { ScrewState } from './state/screw-state.svelte.ts';
import type { Ui } from './state/ui.ts';

/** @returns The view state of an application wired to the browser and a Moonraker printer. */
export function createUi(): Ui {
	const log = new LogBook();
	const context = createAppContext({
		printer: new MoonrakerPrinter(log),
		storage: new LocalStorageAdapter(localStorage),
		clock: new SystemClock(),
		notices: log,
		planner: new WorkerPlanner(),
		capabilities: { printerControl: !HOSTED }
	});
	const app = new AppState(context, log);
	return { app, map: new MapState(app), screws: new ScrewState(app) };
}
