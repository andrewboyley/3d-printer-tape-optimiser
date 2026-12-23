/**
 * @module End-to-end test setup: the production build served locally, or the app already running at
 * `BASE_URL` (the container, see `scripts/e2e-docker.sh`).
 */
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const external = process.env.BASE_URL;
const url = external ?? 'http://127.0.0.1:4173';
// Outside CI a system Chromium is used when there is one, so that nothing has to be downloaded.
const system = '/usr/bin/chromium';
const executablePath = !process.env.CI && existsSync(system) ? system : undefined;

export default defineConfig({
	testDir: 'e2e',
	use: { baseURL: url, launchOptions: { executablePath } },
	webServer: external
		? undefined
		: { command: 'pnpm build && pnpm preview --host 127.0.0.1 --port 4173 --strictPort', url }
});
