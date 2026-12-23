import { expect, test } from '@playwright/test';

test('the built app loads without errors', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
	await page.goto('/');
	await expect(page).toHaveTitle('Bed tape planner');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bed tape planner');
	expect(errors).toEqual([]);
});
