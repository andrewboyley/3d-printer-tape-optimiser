import {
	bedCard,
	connect,
	connectAndHome,
	hoverMap,
	measureGrid,
	openDetails
} from './support/app.ts';
import { expect, test } from './support/test.ts';

test('measuring the grid probes every point and plans', async ({ page, printer }) => {
	await connectAndHome(page, printer);
	await expect(page.locator('#gridInfo')).toContainText('144 points');
	await measureGrid(page);
	expect(printer.probeCount).toBe(144);
	await expect(page.locator('#steps li.current')).toHaveText('3 Calibrate');
	await expect(page.locator('#bPlan')).toBeEnabled();
	await expect(page.locator('#planStats')).toContainText('predicted');
	await expect(page.locator('[data-why="bLineBefore bLineAfter"]')).toContainText(
		"measure 'before' first"
	);
	await expect(page.locator('#bLineBefore')).toBeEnabled();
	await expect(page.locator('#bLineAfter')).toBeDisabled();
	await hoverMap(page, 120, 120);
	await expect(page.locator('#readout')).toContainText(/height [+-]?\d/);

	await page.getByRole('radio', { name: 'Predicted after planned tape' }).check();
	await hoverMap(page, 121, 121);
	await expect(page.locator('#readout')).toContainText(/predicted [+-]?\d/);
});

test('a higher tape saving plans less tape', async ({ page, printer }) => {
	await connectAndHome(page, printer);
	await measureGrid(page);
	const metres = async () => parseFloat(await page.locator('#tapeLength').innerText());
	const saving = page.locator('#s_tapeCost');
	await openDetails(page.locator('details:has(#s_tapeCost)'));
	await expect(saving).toHaveValue('10');
	const before = await metres();

	await saving.fill('-5');
	await saving.press('Tab');
	await expect(saving).toHaveValue('10');

	await saving.fill('200');
	await saving.press('Tab');
	await page.locator('#bPlan').click();
	await expect.poll(metres).toBeLessThan(before);
});

test('while measuring, other commands are blocked and it can be stopped', async ({
	page,
	printer,
	dialogs
}) => {
	await connectAndHome(page, printer);
	await measureGrid(page);
	await openDetails(bedCard(page));
	await page.locator('#edgeL').fill('60');
	await page.locator('#edgeF').fill('60');
	await expect(page.locator('#bEdgeApply')).toBeEnabled();
	await expect(page.locator('#bPlan')).toBeEnabled();
	const release = printer.holdProbes();
	await page.locator('#bGrid').click();
	await expect(page.locator('#progress')).toHaveText('Grid: starting');
	for (const name of 'Home Park Grid Mesh MeshFile Plan EdgeGo EdgeApply ScrewsKlipper Import Reset'.split(
		' '
	))
		await expect(page.locator(`#b${name}`)).toBeDisabled();
	await expect(page.locator('#bEstop')).toBeEnabled();

	await page.locator('#bStop').click();
	release();
	await expect(page.locator('#runBar')).toBeHidden();
	await expect(page.locator('#log')).toContainText('ERROR: Stopped by user');
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
	await expect(page.locator('#bGrid')).toBeEnabled();
	expect(printer.probeCount).toBe(145);
	expect(printer.scripts.at(-1)).toBe('G1 Z10 F900');
	expect(dialogs.at(-1)).toBe('Stopped by user');
});

test('a Klipper mesh is imported without probing', async ({ page, printer }) => {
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
	await page.locator('#bMesh').click();
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
	await expect(page.locator('#log')).toContainText('imported mesh "t": 3×3 points');
	expect(printer.probeCount).toBe(0);
});

test('a missing mesh is reported', async ({ page, printer, dialogs }) => {
	await page.goto('/');
	await connect(page, printer);
	await page.locator('#bMesh').click();
	await expect(page.locator('#log')).toContainText('ERROR: No bed mesh loaded in Klipper');
	expect(dialogs).toEqual(['No bed mesh loaded in Klipper']);
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(0);
});

test('calibrate, place the rest and verify', async ({ page, printer }) => {
	await connectAndHome(page, printer);
	await measureGrid(page);
	await expect(page.locator('#fitInfo tbody tr')).toHaveCount(0);

	await page.locator('#bLineBefore').click();
	await expect(page.locator('#lineInfo')).toHaveText('"Before" line measured.');
	await expect(page.locator('#bLineAfter')).toBeDisabled();
	await page
		.locator('#plannedList')
		.getByRole('button', { name: /^Mark .*placed$/ })
		.first()
		.click();
	const flat = printer.surface;
	printer.surface = (x, y) => flat(x, y) + 0.03;
	await page.locator('#bLineAfter').click();
	await expect(page.locator('#lineInfo')).toContainText('Calibrated');
	await expect(page.locator('#fitInfo tbody tr')).toHaveCount(1);

	await page
		.locator('#plannedList')
		.getByRole('button', { name: /^Mark .*placed$/ })
		.first()
		.click();
	await expect(page.locator('#placedList .piece')).toHaveCount(2);
	await measureGrid(page);
	await expect(page.locator('#fitInfo tbody tr')).toHaveCount(2);
});
