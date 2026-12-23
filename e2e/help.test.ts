/** @module The prerendered help page. */
import { expect, test } from './support/test.ts';

const TITLE = 'How the bed tape planner works';
const URL = 'https://bed-tape-planner.netlify.app/help';

for (const path of ['/help', '/help/'])
	test(`${path} loads directly with its own title and tags`, async ({ page }) => {
		const response = await page.goto(path);
		// The content is in the file itself, for crawlers and readers without JavaScript.
		const html = await response!.text();
		expect(html).toContain('The 30-second version');
		expect(html).toContain('class="katex-display"');
		expect(html).not.toContain(
			'<title>Bed tape planner – flatten a warped 3D printer bed with tape'
		);
		await expect(page).toHaveTitle(TITLE);
		for (const tag of ['meta[name="description"]', 'meta[property="og:title"]', 'title'])
			await expect(page.locator(`head ${tag}`)).toHaveCount(1);
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', URL);
		await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', URL);
		await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
	});

test('maths, fonts and figures load under the policy', async ({ page }) => {
	await page.goto('/help');
	await expect(page.locator('.katex').first()).toBeVisible();
	const images = page.locator('main img');
	await expect(images).toHaveCount(9);
	for (const image of await images.all()) {
		await image.scrollIntoViewIfNeeded();
		await expect(image).toHaveJSProperty('complete', true);
		await expect(image).not.toHaveJSProperty('naturalWidth', 0);
	}
	const failedFonts = await page.evaluate(async () => {
		await document.fonts.ready;
		return [...document.fonts].filter((font) => font.status === 'error').map((font) => font.family);
	});
	expect(failedFonts).toEqual([]);
});

test('every entry of the contents leads to a section', async ({ page }) => {
	await page.goto('/help');
	const links = page.getByRole('navigation', { name: 'Contents' }).getByRole('link');
	expect(await links.count()).toBeGreaterThan(10);
	for (const link of await links.all()) {
		const target = (await link.getAttribute('href'))!;
		await link.click();
		await expect(page).toHaveURL(new RegExp(`/help${target}$`));
		await expect(page.locator(`${target} h2`)).toBeInViewport();
	}
});

test('the plot follows its sliders', async ({ page }) => {
	await page.goto('/help');
	const curve = page.locator('#rise');
	const readout = page.locator('.readout');
	await expect(readout).toContainText('%');
	// Sliders only react once the page is hydrated.
	await page.waitForLoadState('networkidle');
	for (const name of ['Strip width', 'Effective height h', 'Bridging length ℓ']) {
		const before = await curve.getAttribute('points');
		await page.getByRole('slider', { name }).press('ArrowRight');
		await expect(curve).not.toHaveAttribute('points', before!);
	}
	await page.getByRole('slider', { name: 'Strip width' }).fill('200');
	await expect(readout).toContainText(/1\d\d\s%/);
});

test('the header link opens the help and the back link returns', async ({ page }) => {
	await page.goto('/');
	await page.locator('header').getByRole('link', { name: 'How it works' }).click();
	await expect(page).toHaveTitle(TITLE);
	await page.getByRole('link', { name: 'Back to the planner' }).click();
	await expect(page.getByRole('heading', { level: 2, name: /Bed map/ })).toBeVisible();
});

test.describe('phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('nothing overflows sideways', async ({ page }) => {
		await page.goto('/help');
		const width = await page.evaluate(() => document.documentElement.scrollWidth);
		expect(width).toBe(390);
	});

	test('the app header stays one row with the help link', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('#help')).toBeInViewport({ ratio: 1 });
		await expect(page.locator('#github')).toBeInViewport({ ratio: 1 });
		expect((await page.locator('header').boundingBox())!.height).toBeLessThan(50);
	});
});

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('the help is readable', async ({ page }) => {
		await page.goto('/help');
		await expect(page.getByRole('heading', { level: 2, name: 'The tape model' })).toBeVisible();
		await expect(page.locator('.katex').first()).toBeVisible();
		await expect(page.getByText('It needs JavaScript')).toHaveCount(0);
	});
});
