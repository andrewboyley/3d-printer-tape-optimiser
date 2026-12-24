/** @module Every control explains itself by a title or an accessible description. */
import type { Page } from '@playwright/test';
import { bedCard, connectAndHome, measureGrid, openDetails, sessionCard } from './support/app.ts';
import { unexplained } from './support/hints.ts';
import { expect, test } from './support/test.ts';

async function openAll(page: Page) {
	await openDetails(bedCard(page));
	await openDetails(sessionCard(page));
	for (const id of [
		'#logBox',
		'#ownMesh',
		'#step1 details.sub:has(#s_nx)',
		'#step2 details.sub:has(#s_W)',
		'#step2 details.sub details.sub'
	])
		await openDetails(page.locator(id));
}

test('every button and number input says what it does', async ({ page, printer }) => {
	await connectAndHome(page, printer);
	await measureGrid(page);
	await openAll(page);
	await page.locator('#bScrewAdd').click();
	await expect(page.locator('#plannedList .piece').first()).toBeVisible();
	await page.locator('#bNext').click();
	await page.locator('#bSelPlaced').click();
	await openDetails(page.locator('#placedList .piece details').first());
	expect(await unexplained(page)).toEqual([]);
});

test('a term explains itself when tapped', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	const term = page.locator('#legend details').first();
	await term.locator('summary').click();
	await expect(term.locator('div')).toBeInViewport({ ratio: 1 });
	await expect(term).toContainText('probe can touch');
});
