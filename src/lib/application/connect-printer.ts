/** @module Use case: connect to the printer and take over what it knows about itself. */
import type { AppContext } from './context.ts';
import { readPrinterConfig } from './read-printer-config.ts';
import { updateSettings } from './session-files.ts';

/**
 * Remembers the address, connects and reads the printer configuration.
 *
 * @param context - Dependencies.
 * @param host - Moonraker address as typed.
 * @throws If the connection fails. A configuration that cannot be read is only logged.
 */
export async function connectPrinter(context: AppContext, host: string): Promise<void> {
	updateSettings(context, { host: host.trim() });
	await context.printer.connect(host.trim());
	context.notices.notify(`connected to ${host.trim()}`);
	try {
		await readPrinterConfig(context);
	} catch (error) {
		context.notices.notify(`setup failed: ${(error as Error).message}`);
	}
}
