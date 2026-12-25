/**
 * @module End-to-end test setup: the production and hosted builds served locally, or the app already
 * running at `BASE_URL` (the container, see `scripts/e2e-docker.sh`), which has no hosted build.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const external = process.env.BASE_URL;
// Worktrees may test at the same time, so each folder has its own pair of ports from 20000 to 29999.
const folder = createHash('sha256')
	.update(import.meta.dirname)
	.digest()
	.readUInt16BE();
const port = Number(process.env.E2E_PORT ?? 20_000 + 2 * (folder % 5000));
const url = external ?? `http://127.0.0.1:${port}`;
const hostedUrl = `http://127.0.0.1:${port + 1}`;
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
					command: `pnpm build:hosted && pnpm build && pnpm preview --host 127.0.0.1 --port ${port} --strictPort`,
					url
				},
				{ command: `node e2e/support/static-server.ts ${port + 1}`, url: hostedUrl }
			]
});
