/** @module Sending G-code the way every use case does it: logged, with its output captured. */
import type { AppContext } from './context.ts';
import type { GcodeOptions } from './ports/printer-port.ts';

/**
 * @param context - Dependencies.
 * @param script - G-code lines.
 * @param options - Request options.
 * @returns The output produced while the script ran.
 */
export async function runGcode(
	{ printer, notices }: AppContext,
	script: string,
	options?: GcodeOptions
): Promise<string[]> {
	const output: string[] = [];
	const stopListening = printer.onGcodeOutput((line) => output.push(line));
	notices.notify(`> ${script.replace(/\n/g, ' | ')}`);
	try {
		await printer.sendGcode(script, options);
	} finally {
		stopListening();
	}
	return output;
}
