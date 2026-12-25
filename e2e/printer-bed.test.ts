import type { Page } from '@playwright/test';
import {
	bedCard,
	clickMap,
	connect,
	connectAndHome,
	dragOnMap,
	exportSession,
	hoverMap,
	measureGrid,
	openDetails
} from './support/app.ts';
import { expect, test } from './support/test.ts';

const rows = (page: Page) => page.locator('#screwTable tbody tr:has(input)');
const cell = (page: Page, row: number, field: 'name' | 'x' | 'y') =>
	page.locator(`#screwTable input[data-i="${row}"][data-f="${field}"]`);

async function addScrews(page: Page, screws: [string, number, number][]) {
	for (const [name, x, y] of screws) {
		await page.locator('#bScrewAdd').click();
		const row = (await rows(page).count()) - 1;
		await cell(page, row, 'x').fill(String(x));
		await cell(page, row, 'y').fill(String(y));
		await cell(page, row, 'name').fill(name);
	}
}

async function expectNames(page: Page, names: string[]) {
	await expect(rows(page)).toHaveCount(names.length);
	for (const [row, name] of names.entries())
		await expect(cell(page, row, 'name')).toHaveValue(name);
}

const THREE: [string, number, number][] = [
	['front left', 30, 30],
	['front right', 205, 30],
	['back right', 205, 205]
];

test('screw table: validate and delete', async ({ page }) => {
	await page.goto('/');
	await openDetails(bedCard(page));
	for (let i = 0; i < 3; i++) await page.locator('#bScrewAdd').click();
	await expectNames(page, ['Screw 1', 'Screw 2', 'Screw 3']);
	for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Delete screw 1' }).click();
	await addScrews(page, THREE);

	const table = page.locator('#screwTable tbody');
	await cell(page, 1, 'x').fill('abc');
	await expect(cell(page, 1, 'x')).toHaveClass(/bad/);
	await expect(table).toContainText('X: not a number');
	await expect(page.locator('#screwNote')).toContainText('not saved');
	expect((await exportSession(page)).settings.screws[1].x).toBe(205);
	await cell(page, 1, 'x').fill('999');
	await expect(table).toContainText('off the bed');
	await cell(page, 1, 'x').fill('205');
	await expect(page.locator('#screwTable .bad')).toHaveCount(0);

	await page.getByRole('button', { name: 'Delete screw 3' }).click();
	await expectNames(page, ['front left', 'front right']);
});

test('the screw to leave alone is marked once the bed is measured', async ({ page, printer }) => {
	// A bed tilted to the right only, over screws at x = 30, 205 and 117.5 (the middle one).
	printer.surface = (x) => x / 1000;
	await connectAndHome(page, printer);
	await openDetails(bedCard(page));
	await addScrews(page, [
		['left', 30, 30],
		['right', 205, 30],
		['middle', 117.5, 205]
	]);
	const star = page.getByRole('img', { name: 'reference' });
	const legend = page.locator('#legend');
	await expect(star).toHaveCount(0);
	await expect(legend).not.toContainText('★');

	await measureGrid(page);
	const starred = rows(page).filter({ has: star });
	await expect(starred).toHaveCount(1);
	await expect(starred.locator('[data-f="name"]')).toHaveValue('middle');
	await expect(legend).toContainText('★');
	await expect(page.locator('#screws div').filter({ hasText: '★' })).toHaveText(
		/^\s*middle ★ Leave this one: turning the others takes the least work\s*$/
	);
});

test('screws are added and dragged on the map, then deleted', async ({ page }) => {
	await page.goto('/');
	await openDetails(bedCard(page));
	const addOnMap = page.locator('#bScrewMap');
	await addOnMap.click();
	await expect(addOnMap).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('#mapHint')).toContainText('Click the map');
	await clickMap(page, 30, 200);
	await expect(rows(page)).toHaveCount(1);
	await page.keyboard.press('Escape');
	await expect(addOnMap).toHaveAttribute('aria-pressed', 'false');

	const near = async (field: 'x' | 'y', value: number) =>
		expect(Math.abs(Number(await cell(page, 0, field).inputValue()) - value)).toBeLessThanOrEqual(
			1
		);
	await near('x', 30);
	await near('y', 200);
	await dragOnMap(page, [30, 200], [100, 150]);
	await near('x', 100);
	await near('y', 150);
	await hoverMap(page, 100, 150);
	await expect(page.locator('#readout')).toContainText('X 100  Y 150');
	const [saved] = (await exportSession(page)).settings.screws;
	expect(saved.x).toBe(Number(await cell(page, 0, 'x').inputValue()));

	await page.getByRole('button', { name: 'Delete screw 1' }).click();
	await expect(page.locator('#screwTable')).toContainText('No screws yet.');
});

test('thread and direction are kept over a reload', async ({ page }) => {
	await page.goto('/');
	await openDetails(bedCard(page));
	await addScrews(page, THREE);
	const thread = page.locator('#thread');
	await thread.selectOption('0.7');
	await expect(page.locator('#pitchLabel')).toBeHidden();
	await expect(page.locator('#sumBed')).toContainText('M4');
	await thread.selectOption('custom');
	await page.locator('#s_pitch').fill('0.6');
	await page.locator('#s_pitch').press('Tab');
	await page.locator('#cwDir').selectOption('0');
	await expect(page.locator('#sumBed')).toContainText('0.6 mm pitch, CW lowers');

	await page.reload();
	await expect(thread).toHaveValue('custom');
	await expect(page.locator('#s_pitch')).toHaveValue('0.6');
	await expect(page.locator('#cwDir')).toHaveValue('0');
	await expectNames(page, ['front left', 'front right', 'back right']);
	await expect(page.locator('#sumBed')).toContainText('3 screw(s)');
});

test('screws and thread are read from Klipper', async ({ page, printer }) => {
	await page.goto('/');
	await connect(page, printer);
	printer.config = {
		...printer.config,
		screws_tilt_adjust: {
			screw1: [3, 3],
			screw1_name: 'a <x>',
			screw2: [100, 100],
			screw_thread: 'CCW-M4'
		}
	};
	await openDetails(bedCard(page));
	await page.locator('#bScrewsKlipper').click();
	await expectNames(page, ['a x>', 'Screw 2']);
	await expect(page.locator('#screwTable .badge')).toHaveCount(1);
	await expect(page.locator('#thread')).toHaveValue('0.7');
	await expect(page.locator('#cwDir')).toHaveValue('0');
});

test('screw turns follow the clockwise setting', async ({ page, printer }) => {
	// A bed that rises 0.001 mm per mm towards the right.
	printer.surface = (x) => x / 1000;
	await connectAndHome(page, printer);
	await openDetails(bedCard(page));
	await addScrews(page, [
		['left', 30, 30],
		['right', 200, 30],
		['middle', 100, 200]
	]);
	await measureGrid(page);
	await openDetails(page.locator('#step2 details.sub:has(#s_W)'));
	await expect(page.locator('#s_tilt')).toBeChecked();
	await expect(page.locator('#tiltLeftOut')).toHaveCount(0);

	const turns = page.locator('#screws div');
	await expect(turns).toHaveCount(3);
	// The usual M3 screw: 0.5 mm per turn.
	const lines = (left: string, right: string) => [
		new RegExp(`left: raise 0\\.070 mm = ${left} from above, 50°`),
		new RegExp(`right: lower 0\\.100 mm = ${right} from above, 72°`),
		/middle ★/
	];
	await expect(turns).toHaveText(lines('clockwise', 'anticlockwise'));
	await page.locator('#cwDir').selectOption('0');
	await expect(turns).toHaveText(lines('anticlockwise', 'clockwise'));
});
