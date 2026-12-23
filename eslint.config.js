import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

const outerLayers = (...layers) => ({
	group: layers.flatMap((layer) => [`**/${layer}`, `**/${layer}/**`]),
	message: 'Dependencies point inward only (see ARCHITECTURE.md).'
});

const frameworkImports = {
	group: ['svelte', 'svelte/*', '@sveltejs/*', '$app/*', '#app/*'],
	message: 'This layer is framework-free (see ARCHITECTURE.md).'
};

const restrictImports = (...patterns) => ({
	'no-restricted-imports': ['error', { patterns }]
});

export default defineConfig(
	globalIgnores([
		'build/',
		'build-hosted/',
		'.netlify/',
		'demo/build/',
		'.svelte-kit/',
		'test-fixtures/',
		'test-results/',
		'playwright-report/'
	]),
	js.configs.recommended,
	ts.configs.recommended,
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{ languageOptions: { globals: { ...globals.browser, ...globals.node } } },
	{
		files: ['**/*.svelte', '**/*.svelte.ts'],
		languageOptions: { parserOptions: { parser: ts.parser } }
	},
	{
		files: ['src/lib/domain/**/*.ts'],
		ignores: ['**/*.test.ts', '**/testing/**'],
		rules: restrictImports(
			outerLayers('application', 'infrastructure', 'ui', 'routes'),
			frameworkImports,
			{ regex: '^(?!\\.{1,2}/)', message: 'The domain imports nothing outside itself.' }
		)
	},
	{
		files: ['src/lib/application/**/*.ts'],
		ignores: ['**/*.test.ts', '**/testing/**'],
		rules: restrictImports(outerLayers('infrastructure', 'ui', 'routes'), frameworkImports)
	},
	{
		files: ['src/lib/ui/**/*.{ts,svelte}', 'src/routes/**/*.{ts,svelte}'],
		ignores: ['src/lib/ui/composition.ts', '**/*.test.ts'],
		rules: restrictImports({
			...outerLayers('infrastructure'),
			message: 'Only the composition root knows the adapters (see ARCHITECTURE.md).'
		})
	}
);
