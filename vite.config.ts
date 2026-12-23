import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

// The public hosted build (see ui/hosted.ts) never connects anywhere but to its own origin.
const hosted = process.env.VITE_HOSTED === '1';
const out = hosted ? 'build-hosted' : 'build';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: { runes: true },
			adapter: adapter({ pages: out, assets: out, fallback: 'index.html' }),
			// Printers live at whatever LAN address the user types, hence the open connect-src.
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					'connect-src': hosted ? ['self'] : ['self', 'ws:', 'wss:', 'http:', 'https:'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self']
				}
			}
		})
	],
	test: { include: ['src/**/*.test.ts'], testTimeout: 60_000 }
});
