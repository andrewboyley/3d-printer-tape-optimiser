/** @module Pointing at a strip's number, on the map and in the text. */
import { hoverMap, clickMap, importText } from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

test.beforeEach(async ({ page }) => {
	await page.goto('/');
	await importText(page, OVERLAPPING);
});

test('a number on the map wins over the strip lying over it', async ({ page }) => {
	const tip = page.locator('#tip');
	const card = page.locator('#placedList .piece');
	// Right of the number ✓1, where strip 2 already lies.
	await hoverMap(page, 41, 84);
	await expect(tip).toContainText('Placed ✓1');
	await expect(card).toHaveClass(/\bhi\b/);
	await hoverMap(page, 40.5, 84);
	await expect(tip).toContainText('Placed ✓1');
	// Beside the number, the strip on top as before.
	await hoverMap(page, 55, 100);
	await expect(tip).toContainText('Strip 2');
	await expect(card).not.toHaveClass(/\bhi\b/);
	await clickMap(page, 41, 84);
	await expect(page.locator('#stepTxt')).toHaveText('Placed ✓1');
});

test('a number in a note highlights its strip, and selects it', async ({ page }) => {
	const cards = page.locator('#plannedList .piece');
	const panel = page.locator('#stripPanel');
	const inCard = cards.first().getByRole('button', { name: 'Show strip 3' });
	await inCard.hover();
	await expect(cards.nth(1)).toHaveClass(/\bhi\b/);
	await expect(cards.first()).not.toHaveClass(/\bhi\b/);
	await cards.first().locator('.where').hover();
	await expect(cards.first()).toHaveClass(/\bhi\b/);
	await page.mouse.move(2, 2);
	await expect(page.locator('.piece.hi')).toHaveCount(0);

	await page.locator('#bSelStart').click();
	await panel.getByRole('button', { name: 'Show strip ✓1' }).focus();
	await page.keyboard.press('Shift+Tab');
	await page.keyboard.press('Tab');
	await expect(page.locator('#placedList .piece')).toHaveClass(/\bhi\b/);
	await page.keyboard.press('Enter');
	await expect(page.locator('#stepTxt')).toHaveText('Placed ✓1');
	// The button is gone with the old selection, and its highlight with it.
	await expect(page.locator('.piece.hi')).toHaveCount(0);
});

test('a focused number in the list highlights its strip', async ({ page }) => {
	const card = page.locator('#plannedList .piece').nth(1);
	await page.locator('#plannedList .piece').first().locator('.num').focus();
	for (let i = 0; i < 8 && !(await card.locator('.num').evaluate((e) => e.matches(':focus'))); i++)
		await page.keyboard.press('Tab');
	await expect(card).toHaveClass(/\bhi\b/);
});
