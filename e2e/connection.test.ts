import { connect, connectAndHome } from './support/app.ts';
import { expect, test } from './support/test.ts';

test('disconnected: commands are disabled and say why', async ({ page, dialogs }) => {
	await page.goto('/');
	const commands = 'Home Park Grid Mesh EdgeGo ScrewsKlipper Connect';
	for (const name of commands.split(' ')) await expect(page.locator(`#b${name}`)).toBeDisabled();
	await expect(page.locator('#bEstop')).toBeEnabled();
	await expect(page.locator('#meshWhy')).toContainText('not connected');
	await expect(page.locator('#connText')).toHaveText('disconnected');
	await expect(page.locator('#steps li.current')).toHaveText('1 Measure');
	await expect(page.locator('#steps li.locked')).toHaveCount(3);

	await page.locator('#bEstop').click();
	await expect(page.locator('#log')).toContainText('EMERGENCY STOP not sent');
	await expect(page.locator('#logBox')).toHaveAttribute('open');
	// Logged only: an alert would be in the way of pressing stop again.
	expect(dialogs).toEqual([]);
});

test('homing and print state decide what can be done', async ({ page, printer, dialogs }) => {
	const badge = page.locator('#connText');
	const why = page.locator('[data-why="bGrid"]');
	await page.goto('/');
	await connect(page, printer);
	await expect(page.locator('#dot')).toHaveClass('ready');
	await expect(page.locator('#bHome')).toBeEnabled();
	// Homing is part of measuring now.
	await expect(page.locator('#bGrid')).toBeEnabled();

	await page.locator('#bHome').click();
	await expect(page.locator('#bGrid')).toBeEnabled();
	expect(dialogs).toEqual(['Bed clear and nothing under the nozzle?']);
	expect(printer.scripts).toEqual(['G28']);

	printer.update({ print_stats: { state: 'printing' }, heater_bed: { temperature: 60 } });
	await expect(badge).toContainText('printing · homed xyz · bed 60');
	await expect(page.locator('#dot')).toHaveClass('active');
	await expect(page.locator('#bHome')).toBeDisabled();
	await expect(why).toContainText('print is active');
	await expect(page.locator('#heatWarn')).toContainText('wait until it is below 40');

	// What Klipper answers without [virtual_sdcard].
	printer.update({ print_stats: { state: null } });
	await expect(why).toContainText('add [virtual_sdcard] to printer.cfg');
	await expect(page.locator('#bHome')).toBeDisabled();
	await expect(page.locator('#bGrid')).toBeDisabled();
	await expect(page.locator('#bEstop')).toBeEnabled();
});

test('a dropped connection shows as connecting and comes back', async ({ page, printer }) => {
	await page.goto('/');
	await connect(page, printer);

	const restore = printer.drop();
	await expect(page.locator('#connText')).toHaveText('connecting…');
	await expect(page.locator('#bHome')).toBeDisabled();
	await expect.poll(() => printer.called('server.info')).toBe(2);

	restore();
	await expect(page.locator('#connText')).toContainText('connected: ready');
	await expect(page.locator('#log')).toContainText(`reconnected to ${printer.host}`);
});

test('a refused connection stays disconnected and explains in the log', async ({
	page,
	printer
}) => {
	printer.refusal = 'Unauthorized';
	await page.goto('/');
	await page.locator('#host').fill(printer.host);
	await page.locator('#bConnect').click();
	await expect(page.locator('#log')).toContainText('cors_domains');
	await expect(page.locator('#logBox')).toHaveAttribute('open');
	await expect(page.locator('#connText')).toHaveText('disconnected');
});

test('the saved address reconnects on reload', async ({ page, printer }) => {
	await page.goto('/');
	await connect(page, printer);
	await page.reload();
	await expect(page.locator('#connText')).toContainText('connected: ready');
	await expect(page.locator('#host')).toHaveValue(printer.host);
});

test('the emergency stop stays in view and reaches the printer', async ({ page, printer }) => {
	await connectAndHome(page, printer);
	await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
	await expect(page.locator('#bEstop')).toBeInViewport();
	await page.locator('#bEstop').click();
	await expect.poll(() => printer.called('printer.emergency_stop')).toBe(1);
});
