/** @module The dependencies every use case receives. */
import type { Capabilities } from './capabilities.ts';
import type { ClockPort } from './ports/clock-port.ts';
import type { NoticePort } from './ports/notice-port.ts';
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
	capabilities: Capabilities;
}

/** The adapters an application is built from, and what the build allows. */
export interface Adapters {
	printer: PrinterPort;
	storage: StoragePort;
	clock: ClockPort;
	notices: NoticePort;
	capabilities: Capabilities;
}

/**
 * @param adapters - Port implementations.
 * @returns The context to pass to use cases, with the saved session restored.
 * @example const app = createAppContext({ printer, storage, clock, notices, capabilities });
 */
export const createAppContext = ({
	printer,
	storage,
	clock,
	notices,
	capabilities
}: Adapters): AppContext => ({
	capabilities,
	printer,
	clock,
	notices,
	store: new SessionStore(storage, notices),
	activity: new PrinterActivity(),
	soak: new SoakMemory(printer)
});
