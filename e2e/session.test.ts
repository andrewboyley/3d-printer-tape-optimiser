import type { Page } from '@playwright/test';
import { bedCard, exportSession, importText, openDetails, sessionCard } from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

const screwRows = (page: Page) => page.locator('#screwTable tbody tr:has(input)');
const summary = (page: Page) => page.locator('#sumSession');

test('export, reset and import give the same session back', async ({ page, dialogs }) => {
	await page.goto('/');
	await importText(page, OVERLAPPING);
	await openDetails(bedCard(page));
	for (let i = 0; i < 3; i++) await page.locator('#bScrewAdd').click();
	for (let i = 0; i < 3; i++) {
		await page.locator(`input[data-i="${i}"][data-f="x"]`).fill(String(30 + 50 * i));
		await page.locator(`input[data-i="${i}"][data-f="y"]`).fill('40');
	}
	const before = await exportSession(page);

	await page.locator('#bReset').click();
	await expect(summary(page)).toHaveText('0 measurement(s) · 0 placed · 0 planned');
	expect(dialogs.at(-1)).toContain('3 screw(s)');
	await expect(screwRows(page)).toHaveCount(0);

	await importText(page, JSON.stringify(before));
	await expect(summary(page)).toHaveText('1 measurement(s) · 1 placed · 3 planned');
	await expect(screwRows(page)).toHaveCount(3);
	expect(await exportSession(page)).toEqual(before);
});

test('import refuses junk and changes nothing', async ({ page, dialogs }) => {
	await page.goto('/');
	await importText(page, OVERLAPPING);
	await openDetails(sessionCard(page));
	const junk = [
		'not json',
		'[1,2]',
		'{"settings":{},"grids":"x"}',
		OVERLAPPING.replace('"x0":40', '"x0":"<b>"')
	];
	for (const [i, text] of junk.entries()) {
		await importText(page, text);
		await expect.poll(() => dialogs.length).toBe(i + 1);
		expect(dialogs[i]).toContain('Not a tape session file');
	}
	await expect(summary(page)).toHaveText('1 measurement(s) · 1 placed · 3 planned');
});

const EMPTY = { grids: [], placed: [], planned: [], rounds: [] };
const OLD_FORMAT = {
	settings: { screwText: 'FL, 30, 31\nFR, 200, 31\nbad line\nBR, 200, 200', BW: 235 },
	...EMPTY
};

// The browser storage is written directly: it is what the original planner left behind.
for (const [name, saved, count] of [
	['screw text', OLD_FORMAT, 3],
	['a screws string', { settings: { screws: 'A, 1, 2\nB, 3, 4', probeX: -40 }, ...EMPTY }, 2]
] as const)
	test(`a saved session with ${name} is migrated`, async ({ page }) => {
		await page.goto('/');
		await page.evaluate((text) => localStorage.setItem('tapeSession', text), JSON.stringify(saved));
		await page.reload();
		await expect(screwRows(page)).toHaveCount(count);
	});

test('an imported old-format file is migrated', async ({ page }) => {
	await page.goto('/');
	await importText(page, JSON.stringify(OLD_FORMAT));
	await expect(screwRows(page)).toHaveCount(3);
	await expect(page.locator('input[data-i="2"][data-f="name"]')).toHaveValue('BR');
});
