/** @module End-to-end test setup: the production build served locally, driven by the system Chromium. */
import { defineConfig } from '@playwright/test';

const url = 'http://127.0.0.1:4173';

export default defineConfig({
	testDir: 'e2e',
	use: { baseURL: url, launchOptions: { executablePath: '/usr/bin/chromium' } },
	webServer: {
		command: 'pnpm build && pnpm preview --host 127.0.0.1 --port 4173 --strictPort',
		url
	}
});
