/**
 * @module The `test` every spec uses: a fake printer, auto-accepted dialogs, and a check after each
 * test that nothing left localhost and nothing failed.
 */
import { expect, test as base } from '@playwright/test';
import { FakeMoonraker } from './moonraker.ts';

const isLocal = (url: URL) => ['127.0.0.1', 'localhost', ''].includes(url.hostname);

interface Fixtures {
	printer: FakeMoonraker;
	/** How confirmations are answered; accepted unless a test says otherwise. */
	answer: { accept: boolean };
	/** Messages of the alerts and confirmations shown. */
	dialogs: string[];
	clean: void;
}

export const test = base.extend<Fixtures>({
	// Playwright requires the destructuring pattern, even when empty.
	// eslint-disable-next-line no-empty-pattern
	printer: async ({}, use) => {
		const printer = await FakeMoonraker.start();
		await use(printer);
		await printer.close();
	},
	// eslint-disable-next-line no-empty-pattern
	answer: async ({}, use) => use({ accept: true }),
	dialogs: [
		async ({ page, answer }, use) => {
			const messages: string[] = [];
			page.on('dialog', (dialog) => {
				messages.push(dialog.message());
				void (answer.accept ? dialog.accept() : dialog.dismiss());
			});
			await use(messages);
		},
		{ auto: true }
	],
	clean: [
		async ({ context, page }, use) => {
			const problems: string[] = [];
			const outside = (url: URL) => {
				if (isLocal(url)) return false;
				problems.push(`request to ${url}`);
				return true;
			};
			await context.route(outside, (route) => route.abort());
			await context.routeWebSocket(outside, (socket) => socket.close());
			page.on('pageerror', (error) => problems.push(error.message));
			page.on('console', (message) => {
				if (message.type() === 'error') problems.push(message.text());
			});
			await use();
			expect(problems).toEqual([]);
		},
		{ auto: true }
	]
});

export { expect };
