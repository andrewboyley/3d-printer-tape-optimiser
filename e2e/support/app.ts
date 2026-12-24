/** @module What a user does with the app, shared by the specs. */
import { readFile } from 'node:fs/promises';
import { expect, type Locator, type Page } from '@playwright/test';
import type { FakeMoonraker } from './moonraker.ts';

/** Opens a collapsed card or sub-section. */
export async function openDetails(details: Locator): Promise<void> {
	if ((await details.getAttribute('open')) === null) await details.locator('> summary').click();
}

export const bedCard = (page: Page) => page.locator('#cardBed');
export const sessionCard = (page: Page) => page.locator('details:has(#bExport)');

export async function connect(page: Page, printer: FakeMoonraker): Promise<void> {
	await page.locator('#host').fill(printer.host);
	await page.locator('#bConnect').click();
	await expect(page.locator('#connText')).toContainText('connected: ready');
}

export async function connectAndHome(page: Page, printer: FakeMoonraker): Promise<void> {
	await page.goto('/');
	await connect(page, printer);
	await page.locator('#bHome').click();
	await expect(page.locator('#connText')).toContainText('homed xyz');
}

export async function measureGrid(page: Page): Promise<void> {
	const rows = page.locator('#gridHist tbody tr');
	const before = await rows.count();
	await page.locator('#bGrid').click();
	await expect(rows).toHaveCount(before + 1);
	await expect(page.locator('#runBar')).toBeHidden();
}

/** Marks the next strip placed and leaves nothing selected. */
export async function placeNext(page: Page): Promise<void> {
	const start = page.locator('#bSelStart');
	await expect(start.or(page.locator('#bSelPlaced'))).toBeVisible();
	if (await start.isVisible()) await start.click();
	await page.locator('#bSelPlaced').click();
	await page.keyboard.press('Escape');
}

/** Records the example mesh and waits for its plan. */
export async function readExample(page: Page): Promise<void> {
	await page.locator('#bMeshExample').click();
	await page.locator('#bMeshRead').click();
	await expect(page.locator('#tapeLength')).toBeVisible();
}

export async function importText(page: Page, text: string): Promise<void> {
	await page.locator('#fImport').setInputFiles({
		name: 'session.json',
		mimeType: 'application/json',
		buffer: Buffer.from(text)
	});
}

/** The session as the Export button saves it. */
export async function exportSession(page: Page) {
	await openDetails(sessionCard(page));
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.locator('#bExport').click()
	]);
	return JSON.parse(await readFile(await download.path(), 'utf8'));
}

/** Where a bed point is on the map canvas, relative to the canvas. */
export async function onMap(page: Page, x: number, y: number) {
	const canvas = page.locator('#bed');
	const scale = Number(await canvas.getAttribute('data-scale'));
	const margin = Number(await canvas.getAttribute('data-margin'));
	const depth = Number(await page.locator('#s_BD').inputValue());
	return { x: margin + x * scale, y: margin + (depth - y) * scale };
}

export async function clickMap(page: Page, x: number, y: number): Promise<void> {
	await page.locator('#bed').click({ position: await onMap(page, x, y) });
}

export async function hoverMap(page: Page, x: number, y: number): Promise<void> {
	await page.locator('#bed').hover({ position: await onMap(page, x, y) });
}

export async function dragOnMap(
	page: Page,
	from: [number, number],
	to: [number, number]
): Promise<void> {
	await page.locator('#bed').scrollIntoViewIfNeeded();
	const box = (await page.locator('#bed').boundingBox())!;
	const at = async ([x, y]: [number, number]) => {
		const point = await onMap(page, x, y);
		return [box.x + point.x, box.y + point.y] as const;
	};
	await page.mouse.move(...(await at(from)));
	await page.mouse.down();
	await page.mouse.move(...(await at(to)), { steps: 5 });
	await page.mouse.up();
}
