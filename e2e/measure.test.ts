import { predictedRise } from '../src/lib/domain/tape-model.ts';
import type { Rect } from '../src/lib/domain/types.ts';
import {
	bedCard,
	connect,
	connectAndHome,
	exportSession,
	hoverMap,
	importText,
	measureGrid,
	openDetails
} from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

test('measuring the grid probes every point and plans', async ({ page, printer }) => {
	await connectAndHome(page, printer);
	await expect(page.locator('#gridInfo')).toContainText('144 points');
	await measureGrid(page);
	expect(printer.probeCount).toBe(144);
	await expect(page.locator('#steps li.current')).toHaveText('4 Place');
	await expect(page.locator('#steps li').nth(2)).toHaveClass('optional');
	await expect(page.locator('#bLineBefore')).not.toHaveClass(/primary/);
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

test('a tape saving choice plans again and says what changed', async ({ page, printer }) => {
	await connectAndHome(page, printer);
	await measureGrid(page);
	const metres = async () => parseFloat(await page.locator('#tapeLength').innerText());
	await openDetails(page.locator('details:has(#s_tapeCost)'));
	await expect(page.getByRole('radio', { name: /^Balanced/ })).toBeChecked();
	const before = await metres();

	await page.getByRole('radio', { name: /^Least tape/ }).check();
	await expect.poll(metres).toBeLessThan(before);
	await expect(page.locator('#tapeChange')).toContainText('less tape');
	await expect(page.locator('#planStale')).toBeEmpty();
});

test('fewest pieces and no lengthwise cuts plan again', async ({ page, printer }) => {
	await connectAndHome(page, printer);
	await measureGrid(page);
	const pieces = async () =>
		Number(/After the (\d+) planned/.exec(await page.locator('#planStats').innerText())![1]);
	await openDetails(page.locator('details:has(#s_tapeCost)'));
	const before = await pieces();

	await page.getByRole('radio', { name: /^Fewest pieces/ }).check();
	await expect.poll(pieces).toBeLessThan(before);
	await expect(page.locator('#tapeChange')).toContainText(/\d+ fewer pieces?/);
	await expect(page.locator('#sumTape')).toContainText('tape saving: fewest pieces');

	const cuts = page.getByRole('checkbox', { name: /^Allow cutting the roll lengthwise/ });
	await expect(cuts).toBeChecked();
	await cuts.uncheck();
	await expect(page.locator('#sumTape')).toContainText('full width only');
	await expect(page.locator('#plannedList')).not.toContainText('half width');
	const { settings } = await exportSession(page);
	expect(settings).toMatchObject({ tapeCost: 10, pieceCost: 5, halfWidth: false });
});

test('a saved tape saving without a name is shown as it is', async ({ page }) => {
	await page.goto('/');
	await importText(
		page,
		JSON.stringify({ ...JSON.parse(OVERLAPPING), settings: { tapeCost: 25 } })
	);
	await openDetails(page.locator('details:has(#s_tapeCost)'));
	await expect(page.getByRole('radio', { name: /^Custom \(25\)/ })).toBeChecked();
	expect((await exportSession(page)).settings.tapeCost).toBe(25);
});

test('with tape placed a changed setting waits for Re-plan, also after a reload', async ({
	page,
	printer
}) => {
	await connectAndHome(page, printer);
	await measureGrid(page);
	await page.locator('#plannedList .piece button:has-text("Placed")').first().click();
	const length = await page.locator('#tapeLength').innerText();
	await openDetails(page.locator('details:has(#s_tapeCost)'));
	await page.getByRole('radio', { name: /^Least tape/ }).check();
	const note = page.locator('#planStale');
	await expect(note).toHaveText('Settings changed: re-plan to use them.');
	await expect(page.locator('#tapeLength')).toHaveText(length);
	await expect(page.locator('#tapeChange')).toBeEmpty();

	await page.reload();
	await expect(note).toHaveText('Settings changed: re-plan to use them.');
	await page.locator('#bPlan').click();
	await expect(note).toBeEmpty();
});

test('an impossible value stays in the field with the reason under it', async ({ page }) => {
	await page.goto('/');
	await openDetails(page.locator('details:has(#s_maxLayers)'));
	const field = page.locator('#s_maxLayers');
	await field.fill('2.5');
	await field.press('Tab');
	await expect(field).toHaveValue('2.5');
	await expect(field).toHaveAttribute('aria-invalid', 'true');
	await expect(field).toHaveAccessibleDescription('Max layers must be a whole number from 1 to 8');
	await expect(page.locator('#sumTape')).toContainText('max 4 layers');

	await field.fill('3');
	await field.press('Tab');
	await expect(field).not.toHaveAttribute('aria-invalid');
	await expect(page.locator('#s_maxLayers_error')).toBeEmpty();
	await expect(page.locator('#sumTape')).toContainText('max 3 layers');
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
	await page.locator('#klipperTemp').fill('60');
	await page.locator('#bMesh').click();
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
	await expect(page.locator('#log')).toContainText('imported mesh "t": 3×3 points');
	expect(printer.probeCount).toBe(0);
});

test('a missing mesh is reported', async ({ page, printer, dialogs }) => {
	await page.goto('/');
	await connect(page, printer);
	await page.locator('#klipperTemp').fill('60');
	await page.locator('#bMesh').click();
	await expect(page.locator('#log')).toContainText('ERROR: No bed mesh loaded in Klipper');
	expect(dialogs).toEqual(['No bed mesh loaded in Klipper']);
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(0);
});

/** What layers of tape do to the surface; the entered height is close enough to be believed. */
const taped =
	(flat: (x: number, y: number) => number, strips: Rect[], height = 0.05) =>
	(x: number, y: number) =>
		flat(x, y) + predictedRise(strips, [x, y], { height, bridgingLength: 30 });

test('scan a line, place the rest and verify', async ({ page, printer }) => {
	await connectAndHome(page, printer);
	await measureGrid(page);
	await expect(page.locator('#fitInfo tbody tr')).toHaveCount(0);

	await page.locator('#bLineBefore').click();
	await expect(page.locator('#lineInfo')).toHaveText('"Before" line measured.');
	await expect(page.locator('#bLineAfter')).toBeDisabled();
	await expect(page.locator('#bLineAfter')).toHaveClass(/primary/);
	await expect(page.locator('#steps li.current')).toHaveText('3 Calibrate');
	await page
		.locator('#plannedList')
		.getByRole('button', { name: /^Mark .*placed$/ })
		.first()
		.click();
	printer.surface = taped(printer.surface, (await exportSession(page)).placed);
	await page.locator('#bLineAfter').click();
	await expect(page.locator('#lineInfo')).toContainText('Line measured. See');
	await expect(page.locator('#fitInfo tbody tr')).toHaveCount(1);
	await expect(page.locator('#fitRejected')).toBeEmpty();

	await page
		.locator('#plannedList')
		.getByRole('button', { name: /^Mark .*placed$/ })
		.first()
		.click();
	await expect.poll(async () => (await exportSession(page)).placed.length).toBeGreaterThan(1);
	await measureGrid(page);
	await expect(page.locator('#fitInfo tbody tr')).toHaveCount(2);
});

test('a result far from the tape figures asks for one new measurement', async ({
	page,
	printer
}) => {
	await connectAndHome(page, printer);
	await measureGrid(page);
	await page
		.locator('#plannedList')
		.getByRole('button', { name: /^Mark .*placed$/ })
		.first()
		.click();
	const { placed } = await exportSession(page);
	printer.surface = taped(printer.surface, placed, 0.095);
	await measureGrid(page);
	await expect(page.locator('#fitRejected')).toContainText('measure again before adding tape');
	await expect(page.locator('#fitRejected')).toContainText('0.025 to 0.080 mm was expected');
	await expect(page.locator('#fitInfo tbody tr')).toContainText('(not used)');
	await expect(page.locator('#steps li.current')).toHaveText('5 Verify');
	await expect(page.locator('#stripPanel .next')).toContainText('measure again');
	await expect(page.locator('#bSelStart')).not.toHaveClass(/primary/);

	const flat = printer.surface;
	printer.surface = (x, y) => flat(x, y) + 0.001;
	await measureGrid(page);
	await expect(page.locator('#fitRejected')).toBeEmpty();
	await expect(page.locator('#steps li.current')).toHaveText('4 Place');
	await expect(page.locator('#bSelStart')).toHaveClass(/primary/);
	await expect(page.locator('#fitInfo tbody tr')).toContainText('(not used)');
});
