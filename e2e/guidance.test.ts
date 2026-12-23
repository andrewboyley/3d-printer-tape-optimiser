/** @module The advice to measure again after four strips, and the bed temperature of a mesh. */
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { connect } from './support/app.ts';
import { expect, test } from './support/test.ts';

const rows = (page: Page) => page.locator('#gridHist tbody tr');
const temperature = (page: Page) => page.locator('#meshTemp');
const read = (page: Page) => page.locator('#bMeshRead');
const paste = async (page: Page) =>
	page.locator('#meshText').fill(await readFile('e2e/fixtures/printer.cfg', 'utf8'));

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
		await expect(mark).toHaveClass(/primary/);
		const buttons = page.locator('#plannedList .piece > button:last-child');
		await expect(buttons.first()).toHaveClass(/primary/);
		await expect(page.locator('#plannedList .primary')).toHaveCount(1);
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

	test('the temperature of a pasted mesh is asked, kept and compared', async ({ page }) => {
		await page.goto('/');
		await paste(page);
		await expect(temperature(page)).toHaveValue('');
		await expect(read(page)).toBeDisabled();
		await temperature(page).fill('200');
		await expect(page.locator('#step1')).toContainText('from 0 to 150 °C');
		await expect(read(page)).toBeDisabled();
		await temperature(page).fill('60');
		await read(page).tap();
		await expect(rows(page)).toHaveCount(1);
		await expect(rows(page)).toContainText('60');

		await page.locator('#bSelStart').tap();
		await page.locator('#bSelPlaced').tap();
		await paste(page);
		await expect(temperature(page)).toHaveValue('60');
		const warning = page.locator('#meshTempWarning');
		await expect(warning).toBeEmpty();
		await temperature(page).fill('22');
		await expect(warning).toContainText('was at 60 °C');
		await read(page).tap();
		await expect(rows(page)).toHaveCount(2);
		await expect(page.locator('#log')).toContainText('Temperature differs');
	});
});

test('a Klipper mesh is imported at the confirmed temperature', async ({ page, printer }) => {
	printer.mesh = {
		profile_name: 't',
		mesh_min: [10, 10],
		mesh_max: [200, 200],
		probed_matrix: [
			[0, 0.1, 0],
			[0, 0.2, 0],
			[0, 0.1, 0]
		]
	};
	await page.goto('/');
	await connect(page, printer);
	await expect(page.locator('#coldHint')).toContainText('Heating is off');
	await expect(page.locator('#bMesh')).toBeDisabled();
	await page.locator('#klipperTemp').fill('55');
	await page.locator('#bMesh').click();
	await expect(rows(page)).toContainText('55');
	await expect(page.locator('#klipperTemp')).toHaveValue('55');
});
