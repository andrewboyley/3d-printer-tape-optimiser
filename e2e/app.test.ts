import { expect, test } from './support/test.ts';

test('the built app loads without errors', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveTitle('Bed tape planner – flatten a warped 3D printer bed with tape');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bed tape planner');
});

test('links to the source code and the author', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('link', { name: 'Source code on GitHub' })).toHaveAttribute(
		'href',
		'https://github.com/andrewboyley/3d-printer-tape-optimiser'
	);
	await expect(page.locator('footer').getByRole('link', { name: 'Andrew Boyley' })).toHaveAttribute(
		'href',
		'https://www.andrewboyley.co.za'
	);
});
