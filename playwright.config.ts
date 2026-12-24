/**
 * @module End-to-end test setup: the production and hosted builds served locally, or the app already
 * running at `BASE_URL` (the container, see `scripts/e2e-docker.sh`), which has no hosted build.
 */
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const external = process.env.BASE_URL;
const url = external ?? 'http://127.0.0.1:4173';
const hostedUrl = 'http://127.0.0.1:4174';
// Outside CI a system Chromium is used when there is one, so that nothing has to be downloaded.
const system = '/usr/bin/chromium';
const executablePath = !process.env.CI && existsSync(system) ? system : undefined;

export default defineConfig({
	testDir: 'e2e',
	use: { baseURL: url, launchOptions: { executablePath } },
	projects: [
		{ name: 'app', testIgnore: 'hosted.test.ts' },
		...(external
			? []
			: [
					{
						name: 'hosted',
						testMatch: ['hosted.test.ts', 'responsive.test.ts'],
						use: { baseURL: hostedUrl },
						// Tagged tests check nothing this build does differently.
						grepInvert: /@app/
					}
				])
	],
	// Both builds share `.svelte-kit`, so one command makes them in turn; the normal one comes last
	// because `vite preview` serves from there.
	webServer: external
		? undefined
		: [
				{
					command:
						'pnpm build:hosted && pnpm build && pnpm preview --host 127.0.0.1 --port 4173 --strictPort',
					url
				},
				{ command: 'node e2e/support/static-server.ts 4174', url: hostedUrl }
			]
});
