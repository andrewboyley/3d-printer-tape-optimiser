/** @module Meshes pasted or opened from a file, without a printer. */
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { hoverMap } from './support/app.ts';
import { expect, test } from './support/test.ts';

const rows = (page: Page) => page.locator('#gridHist tbody tr');

/** Pastes, and answers the temperature if nothing suggests it. */
async function paste(page: Page, fixture: string) {
	await page.locator('#meshText').fill(await readFile(`e2e/fixtures/${fixture}`, 'utf8'));
	await page.locator('#meshTemp').fill('60');
}

for (const [file, detected, area] of [
	['printer.cfg', 'Klipper bed mesh "default", 3×3 points', false],
	['bed_mesh.json', 'Klipper bed mesh "default", 3×3 points', false],
	['klipper-output.txt', 'Klipper probed points, 3×3 points', true],
	['marlin-bilinear.txt', 'Marlin bilinear grid, 5×5 points', true],
	['marlin-ubl.txt', 'Marlin UBL report, 4×4 points', false],
	['marlin-mbl.txt', 'Marlin mesh bed leveling, 3×3 points', true],
	['prusa-g81.txt', 'Prusa G81 mesh, 7×7 points', true],
	['heightmap.csv', 'RepRapFirmware height map, 5×5 points', false]
] as const)
	test(`a mesh pasted from ${file} needs no printer`, async ({ page, printer }) => {
		await page.goto('/');
		await paste(page, file);
		await expect(page.locator('#meshDetected')).toHaveText(detected);
		await expect(page.locator('#meshMinX')).toHaveCount(area ? 1 : 0);
		await page.locator('#bMeshRead').click();
		await expect(rows(page)).toHaveCount(1);
		await expect(page.locator('#log')).toContainText('imported mesh');
		await expect(page.locator('#meshText')).toHaveValue('');
		await expect(page.locator('#steps li').first()).toContainText('✓');
		expect(printer.calls).toEqual([]);
	});

test('a file is loaded into the box and read on request', async ({ page }) => {
	await page.goto('/');
	await page.locator('#fMeshFile').setInputFiles('e2e/fixtures/printer.cfg');
	await expect(page.locator('#meshText')).toHaveValue(/bed_mesh default/);
	await expect(rows(page)).toHaveCount(0);
	await page.locator('#meshTemp').fill('60');
	await page.locator('#bMeshRead').click();
	await expect(rows(page)).toHaveCount(1);
	// The plan switches the view when it arrives.
	await expect(page.locator('#tapeLength')).toBeVisible();
	await page.getByLabel('Measured now').check();
	await hoverMap(page, 120, 120);
	await expect(page.locator('#readout')).toContainText(/height [+-]?\d/);
});

test('the area is prefilled, editable and kept for the next mesh', async ({ page }) => {
	await page.goto('/');
	await paste(page, 'prusa-g81.txt');
	await expect(page.locator('#meshMinX')).toHaveValue('24');
	await paste(page, 'marlin-bilinear.txt');
	await expect(page.locator('#meshMaxX')).toHaveValue('235');
	await page.locator('#meshMinX').fill('15');
	await page.locator('#meshMaxX').fill('205');
	await page.locator('#bMeshRead').click();
	await expect(page.locator('#log')).toContainText('bed X 15..205, Y 0..235');
	await paste(page, 'marlin-bilinear.txt');
	await expect(page.locator('#meshMinX')).toHaveValue('15');
	await expect(page.locator('#meshMaxX')).toHaveValue('205');
});

test('a plain grid needs to be told which row is the front', async ({ page }) => {
	await page.goto('/');
	await page.locator('#meshText').fill('0.1 0.1 0.1\n0 0 0\n0 0.2 0');
	await expect(page.locator('#meshDetected')).toHaveText('Plain grid of heights, 3×3 points');
	await expect(page.locator('#bMeshRead')).toBeDisabled();
	await page.getByLabel('back of the bed').check();
	await page.locator('#meshTemp').fill('0');
	await page.locator('#bMeshRead').click();
	await expect(rows(page)).toHaveCount(1);
});

test('text without a mesh is explained and cannot be read', async ({ page }) => {
	await page.goto('/');
	await page.locator('#meshText').fill('hello');
	await expect(page.locator('#meshDetected')).toContainText('No bed mesh found');
	await expect(page.locator('#bMeshRead')).toBeDisabled();
	await expect(rows(page)).toHaveCount(0);
});
