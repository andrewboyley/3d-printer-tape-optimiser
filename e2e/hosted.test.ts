/** @module The public hosted build: nothing that talks to a printer. */
import { bedCard, openDetails, sessionCard } from './support/app.ts';
import { unexplained } from './support/hints.ts';
import { expect, test } from './support/test.ts';

test('shows no printer controls and asks for a mesh upload', async ({ page }) => {
	await page.goto('/some/deep/link');
	await expect(page.locator('header')).toContainText('Offline: mesh upload');
	for (const name of ['Connect', 'EMERGENCY STOP', 'Printer address'])
		await expect(page.getByRole('button', { name })).toHaveCount(0);
	await expect(page.locator('#host')).toHaveCount(0);
	await expect(page.getByRole('heading', { name: 'Printer', exact: true })).toHaveCount(0);

	await expect(page.locator('#step1 .next')).toHaveText(
		'Next: upload your Klipper mesh in step 1.'
	);
	await expect(page.locator('#mapBox .empty')).toHaveText('Upload your Klipper mesh in step 1');
	await expect(page.locator('#log')).toContainText('Upload your Klipper bed mesh in step 1.');
	await expect(page.locator('#step3')).toContainText('needs a connected printer');

	await openDetails(bedCard(page));
	await expect(page.locator('#edgeL')).toBeVisible();
	await expect(
		page.locator('#bGrid, #bMesh, #bLineBefore, #bEdgeGo, #bScrewsKlipper, #s_nx')
	).toHaveCount(0);
});

test('an uploaded mesh is planned and step 3 is skipped', async ({ page }) => {
	await page.goto('/');
	await page.locator('#fMeshFile').setInputFiles('e2e/fixtures/printer.cfg');
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
	await expect(page.locator('#steps li.current')).not.toContainText(/Measure|Calibrate/);
});

test('the policy allows no connection to another host', async ({ page }) => {
	await page.goto('/');
	const meta = page.locator('meta[http-equiv="content-security-policy"]');
	const policy = await meta.getAttribute('content');
	expect(policy).toMatch(/connect-src 'self'(;|$)/);
	expect(policy).not.toContain('ws:');
});

test.describe('phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('the header is one row and its help fits the screen', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('#offline > span')).toBeInViewport({ ratio: 1 });
		expect((await page.locator('header').boundingBox())!.height).toBeLessThan(50);
		await page.getByLabel('About offline mode').tap();
		await expect(page.locator('#offline details > div')).toBeInViewport({ ratio: 1 });
	});
});

test('every button and number input says what it does', async ({ page }) => {
	await page.goto('/');
	await page.locator('#fMeshFile').setInputFiles('e2e/fixtures/printer.cfg');
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
	await openDetails(bedCard(page));
	await openDetails(page.locator('#step2 details.sub'));
	await openDetails(sessionCard(page));
	expect(await unexplained(page)).toEqual([]);
});
