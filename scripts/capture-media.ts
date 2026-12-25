/**
 * @module `pnpm media`: regenerates the images in `docs/assets/` (except the hand-written banners
 * and `figures/`) from the built app and the pretend printer of `pnpm demo`.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { chromium, type Page } from '@playwright/test';
import { clickMap, connectAndHome, measureGrid } from '../e2e/support/app.ts';
import { startDemo } from './demo/app.ts';

const OUT = 'docs/assets';
const system = '/usr/bin/chromium';

/** The latest row of the measurement table. */
async function flatnessNow(page: Page) {
	const cells = page.locator('#gridHist tbody tr').last().locator('td');
	return { rms: await cells.nth(3).innerText(), peak: await cells.nth(4).innerText() };
}

/** The map with its legend and colour scale, as a data URL. */
async function mapImage(page: Page): Promise<string> {
	const parts = await Promise.all(
		['#mapBox', '#scale'].map(async (id) => {
			const png = await page.locator(id).screenshot();
			return `<img src="data:image/png;base64,${png.toString('base64')}">`;
		})
	);
	return parts.join('');
}

const dataUrl = async (path: string, type: string) =>
	`data:${type};base64,${(await readFile(path)).toString('base64')}`;

const demo = await startDemo();
const browser = await chromium.launch({
	executablePath: existsSync(system) ? system : undefined
});
try {
	const desktop = { baseURL: demo.url, viewport: { width: 1440, height: 900 } };
	const page = await (await browser.newContext(desktop)).newPage();
	page.on('dialog', (dialog) => void dialog.accept());
	const shot = (name: string) => page.screenshot({ path: `${OUT}/${name}.png` });
	const top = () => page.evaluate(() => window.scrollTo(0, 0));
	const printer = { host: demo.host } as Parameters<typeof connectAndHome>[1];

	await connectAndHome(page, printer);
	await measureGrid(page);
	await page.getByRole('radio', { name: 'Measured now' }).check();
	await top();
	await shot('measured');
	const before = { ...(await flatnessNow(page)), map: await mapImage(page) };

	await page.getByRole('radio', { name: 'Tape', exact: true }).check();
	await page.locator('#step2').scrollIntoViewIfNeeded();
	await shot('plan');

	await top();
	await page.getByRole('radio', { name: '3D' }).check();
	await page.locator('#bed3d[data-ready]').waitFor();
	await shot('3d');
	await page.getByRole('radio', { name: '2D' }).check();

	await clickMap(page, 100, 100);
	if (!(await page.locator('#bSelPlaced').isVisible())) await page.locator('#bNext').click();
	await shot('strip');

	const phone = await (
		await browser.newContext({
			baseURL: demo.url,
			viewport: { width: 390, height: 844 },
			deviceScaleFactor: 2,
			isMobile: true,
			hasTouch: true,
			storageState: await page.context().storageState()
		})
	).newPage();
	await phone.goto('/');
	await phone.locator('#bNext').click();
	await phone.locator('#bed').scrollIntoViewIfNeeded();
	await phone.screenshot({ path: `${OUT}/mobile.png` });
	await phone.context().close();

	const toPlace = page.locator('#plannedList .piece');
	await page.keyboard.press('Escape');
	await page.locator('#bSelStart').click();
	for (let left = await toPlace.count(); left; left--) {
		await page.locator('#bSelPlaced').click();
		await toPlace.nth(left - 1).waitFor({ state: 'detached' });
	}
	await page.keyboard.press('Escape');
	await measureGrid(page);
	await page.getByRole('radio', { name: 'Measured now' }).check();
	const after = { ...(await flatnessNow(page)), map: await mapImage(page) };

	const sheet = await browser.newPage({ viewport: { width: 1280, height: 640 } });
	const column = (title: string, side: typeof before) =>
		`<div><h2>${title}</h2><p>RMS <b>${side.rms} mm</b> · peak to valley <b>${side.peak} mm</b></p>${side.map}</div>`;
	await sheet.setContent(`<style>
		body { margin: 0; padding: 16px 24px; background: #fff; color: #222; font: 16px system-ui, sans-serif;
			display: flex; gap: 32px; width: max-content; }
		h2, p { margin: 0 0 8px; } img { display: block; max-width: 560px; }
	</style>${column('Before', before)}${column('After taping', after)}`);
	await sheet.locator('body').screenshot({ path: `${OUT}/before-after.png` });

	await sheet.setContent(`<style>
		body { margin: 0; width: 1280px; height: 640px; overflow: hidden; background: #f3f3f1; }
		img { display: block; }
	</style>
	<img width="1280" src="${await dataUrl(`${OUT}/banner-light.svg`, 'image/svg+xml')}">
	<img width="1180" style="margin: 0 50px; border: 1px solid #bbb; border-radius: 8px"
		src="${await dataUrl(`${OUT}/strip.png`, 'image/png')}">`);
	await sheet.screenshot({ path: `${OUT}/social-preview.png` });
	console.log('before', before.rms, before.peak, 'after', after.rms, after.peak);
} finally {
	await browser.close();
	await demo.close();
}
