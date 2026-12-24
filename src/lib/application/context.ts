/** @module The dependencies every use case receives. */
import { AutoPlanner } from './auto-plan.ts';
import type { Capabilities } from './capabilities.ts';
import type { ClockPort } from './ports/clock-port.ts';
import type { NoticePort } from './ports/notice-port.ts';
import type { PlannerPort } from './ports/planner-port.ts';
import type { PrinterPort } from './ports/printer-port.ts';
import type { StoragePort } from './ports/storage-port.ts';
import { PrinterActivity } from './printer-activity.ts';
import { SessionStore } from './session-store.ts';
import { SoakMemory } from './soak.ts';

/** Ports and shared application state. */
export interface AppContext {
	printer: PrinterPort;
	store: SessionStore;
	clock: ClockPort;
	notices: NoticePort;
	activity: PrinterActivity;
	soak: SoakMemory;
	planning: AutoPlanner;
	capabilities: Capabilities;
}

/** The adapters an application is built from, and what the build allows. */
export interface Adapters {
	printer: PrinterPort;
	storage: StoragePort;
	clock: ClockPort;
	notices: NoticePort;
	planner: PlannerPort;
	capabilities: Capabilities;
}

/**
 * @param adapters - Port implementations.
 * @returns The context to pass to use cases, with the saved session restored and being planned if it
 * needs it.
 * @example const app = createAppContext({ printer, storage, clock, notices, planner, capabilities });
 */
export function createAppContext({
	printer,
	storage,
	clock,
	notices,
	planner,
	capabilities
}: Adapters): AppContext {
	const store = new SessionStore(storage, notices);
	const activity = new PrinterActivity();
	const planning = new AutoPlanner({ store, activity, planner, notices });
	const soak = new SoakMemory(printer, clock);
	return { capabilities, printer, clock, notices, store, activity, planning, soak };
}
