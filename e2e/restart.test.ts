/** @module Beginning again: unmark all, start over, reset everything and the example mesh. */
import type { Page } from '@playwright/test';
import { bedCard, exportSession, importText, openDetails, sessionCard } from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const step = (page: Page) => page.locator('#stepTxt');

async function twoPlaced(page: Page) {
	await page.goto('/');
	await importText(page, OVERLAPPING);
	await page.locator('#bSelStart').tap();
	await page.locator('#bSelPlaced').tap();
	await page.locator('#bSelPlaced').tap();
}

for (const id of ['#bSelUnmarkAll', '#bUnmarkAll'])
	test(`${id} asks, then puts the marked strips back`, async ({ page, answer, dialogs }) => {
		await twoPlaced(page);
		answer.accept = false;
		await page.locator(id).tap();
		expect(dialogs.at(-1)).toContain('Unmark 2 placed strip(s)?');
		expect(dialogs.at(-1)).toContain('1 measured strip(s) stay');
		await expect(page.locator('#placedList .piece')).toHaveCount(3);
		answer.accept = true;
		await page.locator(id).tap();
		await expect(page.locator('#placedList .piece')).toHaveCount(1);
		await expect(page.locator('#placedList .piece')).toContainText('Start over and measure again');
		await expect(step(page)).toHaveText('3 strip(s) to place');
		await expect(page.locator('#bSelUnmarkAll, #bUnmarkAll')).toHaveCount(0);
	});

test('start over asks, clears the bed and keeps the settings', async ({
	page,
	answer,
	dialogs
}) => {
	await twoPlaced(page);
	await openDetails(bedCard(page));
	await page.locator('#s_BW').fill('230');
	await page.locator('#s_BW').press('Tab');
	await page.getByRole('radio', { name: 'With placed tape' }).tap();
	await page.locator('#meshText').fill('half typed');
	const button = page.getByRole('button', { name: 'Start over…' });
	await page.evaluate(() => window.scrollTo(0, 0));
	await expect(button).toBeInViewport({ ratio: 1 });

	answer.accept = false;
	await button.tap();
	expect(dialogs.at(-1)).toContain('keeps all settings');
	expect(dialogs.at(-1)).toContain('Export session');
	await expect(page.locator('#placedList .piece')).toHaveCount(3);

	answer.accept = true;
	await button.tap();
	await expect(button).toHaveCount(0);
	await expect(page.locator('#step1')).toBeFocused();
	await expect(page.locator('#step1 h2')).toBeInViewport();
	await expect(page.locator('#steps li.current')).toContainText('1');
	await expect(page.locator('#meshText')).toHaveValue('');
	await expect(page.getByRole('radio', { name: 'Measured now' })).toBeChecked();
	await expect(page.locator('#s_BW')).toHaveValue('230');
	await page.reload();
	const { grids, placed, planned } = await exportSession(page);
	expect([grids, placed, planned]).toEqual([[], [], []]);
});

test('reset everything also clears the settings', async ({ page, answer, dialogs }) => {
	await twoPlaced(page);
	await openDetails(sessionCard(page));
	const button = page.getByRole('button', { name: 'Reset everything…' });
	answer.accept = false;
	await button.tap();
	expect(dialogs.at(-1)).toContain('use Start over');
	await expect(page.locator('#placedList .piece')).toHaveCount(3);
	answer.accept = true;
	await button.tap();
	await expect(page.locator('#placedList .piece')).toHaveCount(0);
});

test('the example and real data replace each other, asking when something is lost', async ({
	page,
	answer,
	dialogs
}) => {
	await page.goto('/');
	await importText(page, OVERLAPPING);
	answer.accept = false;
	await page.locator('#bMeshExample').tap();
	await page.locator('#bMeshRead').tap();
	expect(dialogs).toHaveLength(1);
	expect(dialogs[0]).toContain('The example replaces your data');
	await expect(page.locator('#placedList .piece')).toHaveCount(1);
	answer.accept = true;
	await page.locator('#bMeshRead').tap();
	await expect(page.locator('#placedList .piece')).toHaveCount(0);
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
});
