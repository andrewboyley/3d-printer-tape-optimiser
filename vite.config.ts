import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

// The public hosted build (see ui/hosted.ts) never connects anywhere but to its own origin.
const hosted = process.env.VITE_HOSTED === '1';
// Netlify puts its badge on free sites; this is the inline script in the badge's frame.
const NETLIFY_BADGE = 'sha256-BkKP2XO6WOEc3kXOiLr2ZoY83hamalKjPY9xBcbXVuw=';
const out = hosted ? 'build-hosted' : 'build';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: { runes: true },
			// Absolute asset URLs: the help page is also served at `/help/`.
			paths: { relative: false },
			adapter: adapter({ pages: out, assets: out, fallback: 'index.html' }),
			// Printers live at whatever LAN address the user types, hence the open connect-src.
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': hosted ? ['self', NETLIFY_BADGE] : ['self'],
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
	build: {
		// The policy allows no data: fonts, so small KaTeX fonts must stay files.
		assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
		// The licences of the bundled packages ask to be shipped with every copy.
		license: { fileName: 'third-party-licenses.txt' }
	},
	test: { include: ['src/**/*.test.ts'], testTimeout: 60_000 }
});
