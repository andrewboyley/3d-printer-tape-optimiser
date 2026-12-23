import { expect, test } from './support/test.ts';

test('the built app loads without errors', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveTitle('Bed tape planner');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bed tape planner');
});
