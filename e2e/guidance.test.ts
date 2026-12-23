/** @module The advice to measure again after four strips. */
import type { Page } from '@playwright/test';
import { expect, test } from './support/test.ts';

const read = (page: Page) => page.locator('#bMeshRead');

test.describe('phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('after four strips every place says to measure again', async ({ page }) => {
		await page.goto('/');
		await page.locator('#bMeshExample').tap();
		await read(page).tap();
		const panel = page.locator('#stripPanel');
		const mark = panel.locator('#bSelPlaced');
		expect(await page.locator('#plannedList .piece').count()).toBeGreaterThan(4);
		await page.evaluate(() => window.scrollTo(0, 0));
		await panel.getByRole('button', { name: 'Start with strip 1' }).tap();
		for (let number = 1; number <= 4; number++) {
			await expect(mark).toHaveClass(/primary/);
			await mark.tap();
		}
		const advice = '4 strips are on: put the sheet back';
		const short = 'measure again before adding more';
		await expect(panel).toContainText(short);
		await expect(page.locator('#step4 > .next').last()).toContainText(advice);
		await expect(page.locator('#step5 > .next')).toContainText(advice);
		await expect(page.locator('#steps li.current')).toContainText('Verify');
		await expect(page.locator('#stripPanel .primary, #plannedList .primary')).toHaveCount(0);
		await expect(page.locator('#bed')).toBeInViewport({ ratio: 1 });
		await expect(mark).toBeInViewport({ ratio: 1 });

		await panel.getByRole('button', { name: 'Undo ✓4' }).tap();
		await expect(panel).not.toContainText(short);
		await expect(mark).toHaveClass(/primary/);
		await mark.tap();
		// Advice, not a lock.
		await mark.tap();
		await expect(page.locator('#step5 > .next')).toContainText('5 strips are on');
		await expect(page.locator('#placedList .piece')).toHaveCount(5);
	});
});
