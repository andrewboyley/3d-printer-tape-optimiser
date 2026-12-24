import type { Page } from '@playwright/test';
import { bedCard, connect, importText, onMap, openDetails } from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

const overflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const canvasRatio = (page: Page) =>
	page
		.locator('#bed')
		.evaluate((bed: HTMLCanvasElement) => [bed.width, parseFloat(bed.style.width)]);

test('an empty map says what to do, and the legend explains the symbols', async ({
	page,
	printer
}) => {
	const message = page.locator('#mapBox .empty');
	await page.goto('/');
	await expect(message).toHaveText('Connect to the printer, then Measure grid');
	const swatch = (kind: string) => page.locator(`#legend .swatch.${kind}`);
	for (const kind of ['reach', 'screw']) await expect(swatch(kind)).toBeVisible();
	await page.getByRole('radio', { name: 'Tape', exact: true }).check();
	for (const kind of ['planned', 'placed']) await expect(swatch(kind)).toBeVisible();
	await page.getByRole('radio', { name: 'Measured now' }).check();
	// The measured map has no tape to explain.
	for (const kind of ['planned', 'placed']) await expect(swatch(kind)).toHaveCount(0);
	await expect(page.locator('#scale')).toBeHidden();
	await connect(page, printer);
	await expect(message).toHaveText('Measure grid');
	await importText(page, OVERLAPPING);
	await expect(message).toBeHidden();
	await expect(page.locator('#scaleHi')).toHaveText(/^\+[\d.]+ high$/);
});

test('help opens and closes with Escape', async ({ page }) => {
	await page.goto('/');
	const help = page.locator('header details.i');
	await help.locator('summary').click();
	await expect(help).toContainText('cors_domains');
	await expect(help).toHaveAttribute('open');
	await page.keyboard.press('Escape');
	await expect(help).not.toHaveAttribute('open');
});

for (const deviceScaleFactor of [1, 2])
	test.describe(`800 px wide at ${deviceScaleFactor}×`, () => {
		test.use({ viewport: { width: 800, height: 1000 }, deviceScaleFactor });

		test('nothing overflows and the map is sharp', async ({ page }) => {
			await page.goto('/');
			await importText(page, OVERLAPPING);
			await openDetails(bedCard(page));
			await expect(page.locator('#stepper')).toBeVisible();
			expect(await overflow(page)).toBe(0);
			const [pixels, width] = await canvasRatio(page);
			expect(pixels).toBe(Math.round(width * deviceScaleFactor));
		});
	});

test.describe('phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('tapping a strip fills the panel without a tooltip', async ({ page }) => {
		await page.goto('/');
		await importText(page, OVERLAPPING);
		await expect(page.locator('#stepTxt')).toHaveText('3 strip(s) to place');
		await page.locator('#bed').tap({ position: await onMap(page, 70, 90) });
		await expect(page.locator('#stripPanel')).toContainText('Strip 2 · 3 left to place');
		await expect(page.locator('#tip')).toBeHidden();
	});

	test('header and step tracker are one row, without horizontal scroll', async ({ page }) => {
		await page.goto('/');
		await importText(page, OVERLAPPING);
		const middles = async (selector: string) => {
			const boxes = await page.locator(selector).all();
			return Promise.all(
				boxes.map(async (element) => {
					const box = (await element.boundingBox())!;
					return box.y + box.height / 2;
				})
			);
		};
		const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
		const header = await middles('header :is(h1, #conn, #bHostToggle, #bEstop)');
		expect(header).toHaveLength(4);
		expect(spread(header)).toBeLessThan(8);
		await expect(page.locator('#bEstop')).toBeInViewport({ ratio: 1 });
		const steps = await middles('#steps li');
		expect(steps).toHaveLength(4);
		expect(spread(steps)).toBeLessThan(2);
		expect(await overflow(page)).toBe(0);

		await expect(page.locator('#host')).toBeHidden();
		await page.getByRole('button', { name: 'Printer address' }).tap();
		await expect(page.locator('#host')).toBeVisible();
		expect(await overflow(page)).toBe(0);
	});
});
