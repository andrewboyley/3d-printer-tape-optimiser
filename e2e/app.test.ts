import { expect, test } from './support/test.ts';

test('the built app loads without errors', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveTitle('Bed tape planner – flatten a warped 3D printer bed with tape');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bed tape planner');
});

test('keeps the planner tags and leaves the explanation to the help page', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
		'href',
		'https://bed-tape-planner.netlify.app/'
	);
	await expect(page.locator('meta[property="og:url"]')).toHaveCount(1);
	await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
	await expect(page.getByText('How it works and sources')).toHaveCount(0);
	await expect(page.locator('footer').getByRole('link', { name: 'How it works' })).toHaveAttribute(
		'href',
		'/help'
	);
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
