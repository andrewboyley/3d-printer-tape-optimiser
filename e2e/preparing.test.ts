/** @module Measuring from whatever state the printer is in. */
import type { Page } from '@playwright/test';
import { connect, openDetails, placeNext } from './support/app.ts';
import type { FakeMoonraker } from './support/moonraker.ts';
import { expect, test } from './support/test.ts';

const rows = (page: Page) => page.locator('#gridHist tbody tr');
const RESTART = 'printer.firmware_restart';

/** A shut down printer with a gantry, and a 3×3 grid at 60 °C. */
async function shutDown(page: Page, printer: FakeMoonraker) {
	printer.addGantry('quad_gantry_level');
	await page.goto('/');
	await connect(page, printer);
	await openDetails(page.locator('#step1 details.sub:has(#s_nx)'));
	for (const [id, value] of [
		['s_nx', '3'],
		['s_ny', '3'],
		['s_measTemp', '60'],
		['s_soak', '1']
	]) {
		await page.locator(`#${id}`).fill(value);
		await page.locator(`#${id}`).press('Tab');
	}
	printer.shutdown('Shutdown due to M112 command');
	await expect(page.locator('#klipperProblem')).toHaveText('Shutdown due to M112 command');
	await expect(page.locator('#bRestart')).toBeEnabled();
	await expect(page.locator('#bGrid')).toBeEnabled();
}

test('from shutdown through one confirmation to a grid, then again without soaking', async ({
	page,
	printer,
	dialogs
}) => {
	await shutDown(page, printer);
	await page.locator('#bGrid').click();
	await expect(rows(page)).toHaveCount(1);
	await expect(page.locator('#runBar')).toBeHidden();
	expect(dialogs).toHaveLength(1);
	expect(dialogs[0]).toMatch(/restart.*soak.*home.*level.*probe 9 points/is);
	expect(printer.called(RESTART)).toBe(1);
	const commands = () => printer.scripts.filter((script) => !script.includes('PROBE'));
	expect(commands()).toEqual([
		'M190 S60',
		'G4 P1000',
		'G28',
		'QUAD_GANTRY_LEVEL',
		'G28 Z',
		'G1 Z10 F900'
	]);
	await expect(page.locator('#step1 .bed-hot')).toHaveCount(0);
	await expect(page.locator('.card .bed-hot').first()).toContainText(
		'Bed is still at 60 °C, so the next measurement can skip the soak.'
	);
	await expect(page.locator('#bBedOffStrips')).toBeVisible();

	printer.calls.length = 0;
	const release = printer.holdProbes();
	await page.locator('#bGrid').click();
	await expect(page.locator('#progress')).toContainText(
		/bed has been at 60 °C for \d+ s, no soak needed/
	);
	release();
	await expect(rows(page)).toHaveCount(2);
	expect(dialogs.at(-1)).toMatch(/has been at 60 °C for \d+ s, no soak needed/);
	expect(commands()).toEqual(['G1 Z10 F900']);

	await page.locator('#bBedOffPrinter').click();
	await expect(page.locator('.bed-hot')).toHaveCount(0);
	expect(printer.scripts.at(-1)).toBe('M140 S0');
});

test('declining sends nothing', async ({ page, printer, answer }) => {
	await shutDown(page, printer);
	answer.accept = false;
	await page.locator('#bGrid').click();
	await page.locator('#bRestart').click();
	await expect(page.locator('#runBar')).toBeHidden();
	expect(printer.called(RESTART)).toBe(0);
	expect(printer.scripts).toEqual([]);
});

test('connecting and reconnecting to a shut down printer commands nothing', async ({
	page,
	printer
}) => {
	printer.shutdown('MCU shutdown');
	await page.goto('/');
	await page.locator('#host').fill(printer.host);
	await page.locator('#bConnect').click();
	await expect(page.locator('#klipperProblem')).toHaveText('MCU shutdown');
	await page.reload();
	await expect(page.locator('#klipperProblem')).toHaveText('MCU shutdown');
	printer.drop()();
	await expect(page.locator('#log')).toContainText('reconnected to');
	await expect(page.locator('#klipperProblem')).toHaveText('MCU shutdown');
	expect(printer.called(RESTART)).toBe(0);
	expect(printer.scripts).toEqual([]);
});

test('a restart that comes back in error stops with Klipper’s message', async ({
	page,
	printer,
	dialogs
}) => {
	await shutDown(page, printer);
	printer.restartFailure = "mcu 'mcu': Unable to connect";
	await page.locator('#bRestart').click();
	await expect(page.locator('#log')).toContainText('Restarting the firmware failed');
	await expect(page.locator('#klipperProblem')).toHaveText("mcu 'mcu': Unable to connect");
	expect(dialogs.at(-1)).toBe("Restarting the firmware failed: mcu 'mcu': Unable to connect");
	expect(printer.called(RESTART)).toBe(1);
	expect(printer.scripts).toEqual([]);
});

test('Klipper’s own mesh is probed and recorded at the bed temperature', async ({
	page,
	printer,
	dialogs
}) => {
	printer.addBedMesh();
	await page.goto('/');
	await connect(page, printer);
	for (const [id, value] of [
		['s_measTemp', '60'],
		['s_soak', '1']
	]) {
		await page.locator(`#${id}`).fill(value);
		await page.locator(`#${id}`).press('Tab');
	}
	await openDetails(page.locator('#ownMesh'));
	await page.locator('#bMeshProbe').click();
	// The app heated it, so it does not ask how hot the bed was.
	await expect(rows(page)).toContainText('60');
	await expect(page.locator('#meshTemp')).toHaveCount(0);
	expect(dialogs[0]).toMatch(/home.*BED_MESH_CALIBRATE/is);
	expect(printer.scripts).toEqual([
		'M190 S60',
		'G4 P1000',
		'G28',
		'BED_MESH_CALIBRATE',
		'G90\nG1 Z10 F900'
	]);
});

test('without [bed_mesh] the mesh is not offered to be probed', async ({ page, printer }) => {
	await page.goto('/');
	await connect(page, printer);
	await openDetails(page.locator('#ownMesh'));
	await expect(page.locator('#bMesh')).toBeVisible();
	await expect(page.locator('#bMeshProbe')).toHaveCount(0);
});

test('Park homes first, after asking', async ({ page, printer, dialogs }) => {
	await page.goto('/');
	await connect(page, printer);
	await page.locator('#bPark').click();
	await expect.poll(() => printer.scripts.length).toBe(2);
	expect(dialogs).toHaveLength(1);
	expect(dialogs[0]).toMatch(/home.*park/is);
	expect(printer.scripts[0]).toBe('G28');
});

test('one temperature field, until a mesh you already have is asked about', async ({
	page,
	printer
}) => {
	printer.addBedMesh({ default: SAVED });
	await page.goto('/');
	await connect(page, printer);
	const fields = page.locator('#step1').getByRole('spinbutton', { name: /bed|°C/i });
	await expect(fields.filter({ visible: true })).toHaveCount(1);
	await expect(page.getByLabel('Heat bed to (°C, 0 = off)')).toBeVisible();
	await expect(page.locator('#meshText')).toBeHidden();

	await openDetails(page.locator('#ownMesh'));
	await expect(page.locator('#meshText')).toBeVisible();
	await page.locator('#bMesh').click();
	await expect(
		page.getByLabel('How hot was the bed when this mesh was probed? (°C)')
	).toBeVisible();
	await expect(fields.filter({ visible: true })).toHaveCount(2);
});

/** A saved profile as Klipper reports it: klippy/extras/bed_mesh.py, `ProfileManager`. */
const SAVED = {
	points: [
		[0, 0.1, 0],
		[0, 0.2, 0],
		[0, 0.1, 0]
	],
	mesh_params: { min_x: 10, max_x: 220, min_y: 10, max_y: 220, x_count: 3, y_count: 3 }
};

async function openOwnMesh(page: Page, printer: FakeMoonraker) {
	await page.goto('/');
	await connect(page, printer);
	await openDetails(page.locator('#ownMesh'));
}

test('after a restart the saved mesh is loaded into the box, then read at the stated temperature', async ({
	page,
	printer,
	dialogs
}) => {
	printer.addBedMesh({ default: SAVED });
	await openOwnMesh(page, printer);
	const about = page.locator('#klipperMeshInfo');
	await expect(about).toContainText('Saved mesh “default”');
	await expect(about).toContainText('3×3');
	await expect(page.locator('#klipperMesh')).toHaveCount(0);
	await page.locator('#meshText').fill('something else');
	await page.getByRole('button', { name: 'Load this saved mesh into the box' }).click();

	await expect(page.locator('#meshText')).toHaveValue(/"mesh_min": \[10,10\]/);
	await expect(page.locator('#meshDetected')).toHaveText('Klipper bed mesh "default", 3×3 points');
	await expect(page.locator('#meshTemp')).toBeFocused();
	await expect(page.locator('#meshText')).toBeInViewport();
	await expect(rows(page)).toHaveCount(0);

	await page.locator('#meshTemp').fill('60');
	await page.locator('#bMeshRead').click();
	await expect(page.locator('#meshOutcome')).toContainText(
		/Recorded mesh default: 3×3 points.*X 10.*at \d/
	);
	await expect(rows(page)).toHaveCount(1);
	expect(printer.scripts).toEqual([]);

	await page.locator('#bMesh').click();
	await page.locator('#bMeshRead').click();
	await expect(page.locator('#meshOutcome')).toContainText('Run a new one to update it');
	expect(dialogs.at(-1)).toContain('Already recorded');
	await expect(rows(page)).toHaveCount(1);
});

test('the bed target is suggested for Klipper’s mesh, not for other text', async ({
	page,
	printer
}) => {
	printer.addBedMesh({ default: SAVED });
	printer.update({ heater_bed: { target: 55 } });
	await openOwnMesh(page, printer);
	await page.locator('#bMesh').click();
	await expect(page.locator('#meshTemp')).toHaveValue('55');
	await page.locator('#meshText').fill('0 0.1 0\n0 0.2 0\n0 0.1 0');
	await expect(page.locator('#meshTemp')).toHaveValue('');
});

test('a mesh that vanished is reported beside the load button', async ({ page, printer }) => {
	printer.addBedMesh({ default: SAVED });
	await openOwnMesh(page, printer);
	await expect(page.locator('#bMesh')).toBeEnabled();
	// Klipper no longer has it, and the page has not heard yet.
	printer.forgetBedMesh();
	await page.locator('#bMesh').click();
	await expect(page.locator('#meshLoadFailure')).toContainText('default');
	await expect(page.locator('#meshText')).toHaveValue('');
});

test('the choices follow Klipper, and say why there is nothing to use', async ({
	page,
	printer
}) => {
	printer.addBedMesh();
	await openOwnMesh(page, printer);
	await expect(page.locator('#bMesh')).toBeDisabled();
	await expect(page.locator('#meshWhy')).toContainText('no usable mesh, loaded or saved');

	printer.addBedMesh({ default: SAVED });
	await expect(page.locator('#meshWhy')).toBeEmpty();
	await expect(page.locator('#klipperMeshInfo')).toContainText('Saved mesh “default”');
	printer.addBedMesh({ default: SAVED, pei: SAVED });
	await page.locator('#klipperMesh').selectOption({ label: 'Saved: pei' });
	await expect(page.locator('#klipperMeshInfo')).toContainText('“pei”');
});

test('a pasted mesh is confirmed by its button, on a phone too', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	await page.locator('#meshText').fill('0 0.1 0\n0 0.2 0\n0 0.1 0');
	await page.getByRole('radio', { name: 'front of the bed' }).check();
	await page.locator('#meshTemp').fill('60');
	await page.locator('#bMeshRead').click();
	await expect(page.locator('#meshOutcome')).toContainText(/Recorded mesh .*3×3 points/);
	await expect(page.locator('#meshOutcome')).toBeInViewport();
});

test('Stop while homing says the move runs on, and probes nothing', async ({ page, printer }) => {
	await page.goto('/');
	await connect(page, printer);
	const release = printer.holdProbes('G28');
	await page.locator('#bGrid').click();
	const bar = page.locator('#progress');
	await expect(bar).toHaveText('Homing…');
	await page.locator('#bStop').click();
	await expect(bar).toContainText('Only EMERGENCY STOP halts it now');
	release();
	await expect(page.locator('#log')).toContainText('ERROR: Stopped by user');
	expect(printer.probeCount).toBe(0);
});

test('a bed heated elsewhere is not soaked again, also after a reload', async ({
	page,
	printer,
	dialogs
}) => {
	printer.heatElsewhere(60, 720);
	await page.goto('/');
	await connect(page, printer);
	for (const [id, value] of [
		['s_measTemp', '60'],
		['s_soak', '300']
	]) {
		await page.locator(`#${id}`).fill(value);
		await page.locator(`#${id}`).press('Tab');
	}
	await expect(page.locator('#gridInfo')).toContainText('bed already soaked');
	await page.reload();
	await expect(page.locator('#gridInfo')).toContainText('bed already soaked');
	expect(printer.scripts).toEqual([]);

	await page.locator('#bGrid').click();
	await expect(rows(page)).toHaveCount(1);
	expect(dialogs.at(-1)).toMatch(/has been at 60 °C for 12 min, no soak needed/);
	expect(printer.scripts.filter((script) => /^(M190|G4)/.test(script))).toEqual([]);
});

test('after tape on a Klipper mesh, the Klipper action is shown and the grid warns first', async ({
	page,
	printer,
	dialogs,
	answer
}) => {
	printer.addBedMesh();
	await page.goto('/');
	await connect(page, printer);
	await openDetails(page.locator('#ownMesh'));
	await page.locator('#bMeshProbe').click();
	await expect(rows(page)).toHaveCount(1);
	// The fake's flat-sided mesh is enough to plan from.
	await placeNext(page);
	await page.reload();
	await connect(page, printer);

	const klipper = page.locator('#bMeshProbe');
	await expect(klipper).toBeVisible();
	await expect(klipper).toHaveClass(/primary/);
	await expect(page.locator('#bGrid')).not.toHaveClass(/primary/);
	await expect(page.locator('#step1')).toContainText('Have Klipper probe a new mesh” instead');

	const sent = printer.scripts.length;
	answer.accept = false;
	await page.locator('#bGrid').click();
	expect(dialogs.at(-1)).toMatch(/other points.*Have Klipper probe a new mesh.*probe 144 points/is);
	expect(printer.scripts).toHaveLength(sent);

	// It can still be closed: a status update must not open it again.
	await page.locator('#ownMesh > summary').click();
	printer.update({ heater_bed: { temperature: 31 } });
	await expect(page.locator('#connText')).toContainText('bed 31');
	await expect(klipper).toBeHidden();
	await page.locator('#ownMesh > summary').click();

	// Not a lock.
	answer.accept = true;
	await klipper.click();
	await expect(rows(page)).toHaveCount(2);
	await expect(klipper).toBeVisible();
});
