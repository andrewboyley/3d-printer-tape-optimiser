/** @module The public hosted build: nothing that talks to a printer. */
import { readFile } from 'node:fs/promises';
import { bedCard, openDetails, sessionCard, readExample } from './support/app.ts';
import { unexplained } from './support/hints.ts';
import { expect, test } from './support/test.ts';

test('shows no printer controls and asks for a pasted mesh', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('header')).toContainText('Offline: paste mesh');
	for (const name of ['Connect', 'EMERGENCY STOP', 'Printer address'])
		await expect(page.getByRole('button', { name })).toHaveCount(0);
	await expect(page.locator('#host')).toHaveCount(0);
	await expect(page.getByRole('heading', { name: 'Printer', exact: true })).toHaveCount(0);

	await expect(page.locator('#step1 .next')).toHaveText('Next: paste your bed mesh in step 1.');
	await expect(page.locator('#mapBox .empty')).toHaveText('Paste your bed mesh in step 1');
	await expect(page.locator('#log')).toContainText('Paste your bed mesh in step 1.');

	await openDetails(bedCard(page));
	await expect(page.locator('#edgeL')).toBeVisible();
	await expect(page.locator('#bGrid, #bMesh, #bEdgeGo, #bScrewsKlipper, #s_nx')).toHaveCount(0);
});

test('only its two pages exist; anything else is a 404 with a way back', async ({ request }) => {
	for (const path of ['/', '/?from=a-link', '/help', '/help/'])
		expect((await request.get(path)).status(), path).toBe(200);
	for (const path of ['/does-not-exist', '/llms.txt', '/.well-known/security.txt']) {
		const response = await request.get(path);
		expect(response.status(), path).toBe(404);
		expect(await response.text(), path).toContain('<a href="/">');
	}
});

test('a pasted mesh is planned and moves on from measuring', async ({ page }) => {
	await page.goto('/');
	await page.locator('#meshText').fill(await readFile('e2e/fixtures/marlin-bilinear.txt', 'utf8'));
	await page.locator('#meshTemp').fill('60');
	await page.locator('#bMeshRead').click();
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
	await expect(page.locator('#steps li.current')).not.toContainText(/Measure/);
});

test('the example mesh can be tried without a printer', async ({ page }) => {
	await page.goto('/');
	await page.locator('#bMeshExample').click();
	await expect(page.locator('#meshDetected')).toContainText('"example", 11×11 points');
	await page.locator('#bMeshRead').click();
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
	await expect(page.locator('#tapeLength')).toBeVisible();
});

test('ships the licences of its bundled packages', async ({ request }) => {
	const text = await (await request.get('/third-party-licenses.txt')).text();
	expect(text).toContain('three.js authors');
});

test('the 3D view works under the policy', async ({ page }) => {
	const violations: string[] = [];
	await page.exposeFunction('violation', (what: string) => violations.push(what));
	await page.addInitScript(() =>
		addEventListener('securitypolicyviolation', (event) =>
			(window as never as { violation(what: string): void }).violation(
				`${event.violatedDirective} ${event.blockedURI}`
			)
		)
	);
	await page.goto('/');
	await readExample(page);
	await page.getByRole('radio', { name: '3D', exact: true }).check();
	await expect(page.locator('#bed3d')).toHaveAttribute('data-ready');
	await expect(page.locator('.bed3d .number').first()).toBeVisible();
	expect(violations).toEqual([]);
});

test('serves the prerendered help page', async ({ page }) => {
	const response = await page.goto('/help');
	expect(await response!.text()).toContain('class="katex-display"');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'How the bed tape planner works'
	);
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
		await expect(page.locator('#github')).toBeInViewport({ ratio: 1 });
		await expect(page.locator('#help')).toBeInViewport({ ratio: 1 });
		expect((await page.locator('header').boundingBox())!.height).toBeLessThan(50);
		await page.getByLabel('About offline mode').tap();
		await expect(page.locator('#offline details > div')).toBeInViewport({ ratio: 1 });
	});
});

test('every button and number input says what it does', async ({ page }) => {
	await page.goto('/');
	await page.locator('#meshText').fill(await readFile('e2e/fixtures/printer.cfg', 'utf8'));
	await page.locator('#meshTemp').fill('60');
	await page.locator('#bMeshRead').click();
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
	await openDetails(bedCard(page));
	await openDetails(page.locator('#step2 details.sub:has(#s_W)'));
	await openDetails(sessionCard(page));
	expect(await unexplained(page)).toEqual([]);
});
