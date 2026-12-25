/** @module What axe can check of WCAG 2.2 A and AA, on both pages, on a wide and a narrow screen. */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './support/test.ts';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const violations = async (page: Page) =>
	(await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map(
		({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(' ')).join(', ')}`
	);

for (const [width, height] of [
	[1280, 900],
	[320, 700]
])
	test.describe(`${width} px wide`, () => {
		test.use({ viewport: { width, height } });

		test('the planner is accessible, empty and with a plan', async ({ page }) => {
			await page.goto('/');
			await expect(page.locator('#bMeshExample')).toBeVisible();
			expect.soft(await violations(page), 'empty').toEqual([]);
			await page.locator('#bMeshExample').click();
			await page.locator('#bMeshRead').click();
			await page.locator('#bSelStart').click();
			expect(await violations(page), 'with a strip selected').toEqual([]);
		});

		test('the help page is accessible', async ({ page }) => {
			await page.goto('/help');
			expect(await violations(page)).toEqual([]);
		});
	});
