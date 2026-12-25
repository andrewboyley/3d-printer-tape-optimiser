/** @module The 3D view of the bed. WebGL cannot be queried, so this reads the canvas's `data-*`. */
import type { Page } from '@playwright/test';
import { bedCard, clickMap, importText, openDetails, readExample } from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

const canvas = (page: Page) => page.locator('#bed3d');
const option = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const number = (page: Page, text: string) =>
	page.locator('.bed3d .number').filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });

async function show3d(page: Page) {
	await option(page, '3D').check();
	await expect(canvas(page)).toHaveAttribute('data-ready');
}

/** A click on the middle of an element's box, which may be drawn over the canvas. */
async function clickOn(page: Page, text: string) {
	await number(page, text).scrollIntoViewIfNeeded();
	const box = (await number(page, text).boundingBox())!;
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test.beforeEach(async ({ page }) => {
	await page.goto('/');
});

test('three.js is loaded only once 3D is opened', async ({ page }) => {
	const scripts: Promise<string>[] = [];
	await page.waitForLoadState('networkidle');
	page.on('response', (response) => {
		if (response.url().endsWith('.js')) scripts.push(response.text());
	});
	await page.reload();
	await importText(page, OVERLAPPING);
	await expect(page.locator('#stepTxt')).toHaveText('3 strip(s) to place');
	const loaded = async () => (await Promise.all(scripts)).join();
	expect(await loaded()).not.toContain('WebGLRenderer');
	await show3d(page);
	expect(await loaded()).toContain('WebGLRenderer');
});

test('the build ships the licences of its bundled packages', async ({ request }) => {
	const text = await (await request.get('/third-party-licenses.txt')).text();
	for (const name of ['svelte', 'three', 'katex']) expect(text).toContain(`## ${name} - `);
	expect(text).toContain('three.js authors');
});

test('switches to 3D and back, and shows what each mode shows', async ({ page }) => {
	await importText(page, OVERLAPPING);
	// Its own switch by the heading, apart from the choice of what to colour by.
	const toggle = page.locator('#mapCard .head').getByRole('radiogroup', { name: 'Map or 3D view' });
	await expect(toggle.getByRole('radio')).toHaveCount(2);
	await toggle.getByRole('radio', { name: '2D' }).focus();
	await page.keyboard.press('ArrowRight');
	await expect(canvas(page)).toHaveAttribute('data-ready');
	await page.keyboard.press('ArrowLeft');
	await expect(page.locator('#bed')).toBeVisible();
	await expect(option(page, '2D')).toBeChecked();
	await option(page, 'Tape').check();
	await show3d(page);
	await expect(page.locator('#bed')).toHaveCount(0);
	await expect(page.locator('.bed3d')).toContainText(/Heights shown \d+× taller/);
	await expect(page.locator('.bed3d')).toContainText('FRONT (you)');
	await expect(page.locator('.bed3d')).toContainText(/Lowest: .+ Highest: /);
	const surface = canvas(page);
	await expect(surface).toHaveAttribute('data-surface', /[1-9]\d+/);
	// The predicted heights include every strip, so all of them lie in the surface.
	await expect(surface).toHaveAttribute('data-levels', '✓1:0,2:0,3:0,4:0');
	await expect(surface).toHaveAttribute('data-next', '2');
	const onlyPlaced = page.getByRole('checkbox', { name: 'Only placed tape' });
	await onlyPlaced.check();
	await expect(surface).toHaveAttribute('data-mode', 'placed');
	await expect(surface).toHaveAttribute('data-levels', '✓1:0');
	await expect(surface).not.toHaveAttribute('data-next');
	await option(page, 'Measured now').check();
	await expect(surface).toHaveAttribute('data-levels', '');
	await expect(page.locator('.bed3d .number')).toHaveCount(0);
	await expect(page.getByRole('checkbox', { name: 'Strips' })).toHaveCount(0);
	await option(page, '2D').check();
	await expect(page.locator('#bed')).toBeVisible();
	await expect(surface).toHaveCount(0);
});

test('predicted heights already include the planned strips, which then lie flat', async ({
	page
}) => {
	await readExample(page);
	await expect(option(page, 'Tape')).toBeChecked();
	await show3d(page);
	const surface = canvas(page);
	const factor = (await surface.getAttribute('data-factor'))!;
	await expect(surface).toHaveAttribute('data-levels', /^(\d+( ×\d+)?:0(\+0)*(,|$))+$/);
	await option(page, 'Measured now').check();
	await expect(surface).toHaveAttribute('data-levels', '');
	await expect(surface).toHaveAttribute('data-factor', factor);
});

test('selection and highlight stay in step with the map, the list and the stepper', async ({
	page
}) => {
	await importText(page, OVERLAPPING);
	await option(page, 'Tape').check();
	await clickMap(page, 120, 90);
	await show3d(page);
	const surface = canvas(page);
	const selected = (await surface.getAttribute('data-selected'))!;
	await expect(number(page, '3')).toHaveClass(/chosen/);
	await clickOn(page, '4');
	await expect(page.locator('#stepTxt')).toHaveText('Strip 4 · 3 left to place');
	await expect(surface).not.toHaveAttribute('data-selected', selected);
	await page.keyboard.press('ArrowLeft');
	await expect(surface).toHaveAttribute('data-selected', selected);
	await clickOn(page, '3');
	await expect(surface).not.toHaveAttribute('data-selected');
	await page.locator('#plannedList .piece').first().hover();
	await expect(surface).toHaveAttribute('data-hovered');
	await expect(number(page, '2')).toHaveClass(/hi/);
});

test('the camera turns, stays above the bed and resets', async ({ page }) => {
	await importText(page, OVERLAPPING);
	await show3d(page);
	const surface = canvas(page);
	const start = (await surface.getAttribute('data-view'))!;
	const view = async () => (await surface.getAttribute('data-view'))!.split(',').map(Number);
	await page.getByRole('button', { name: 'Turn left' }).click();
	await expect(surface).not.toHaveAttribute('data-view', start);
	for (let i = 0; i < 12; i++) {
		await page.getByRole('button', { name: 'Tilt: look from lower down' }).click();
		await page.getByRole('button', { name: 'Zoom in' }).click();
	}
	const [, polar, distance] = await view();
	expect(polar).toBeLessThan(Math.PI / 2);
	expect(distance).toBeGreaterThanOrEqual(0.5);
	await surface.hover();
	await page.mouse.down();
	await page.mouse.move(10, 10, { steps: 4 });
	await page.mouse.up();
	await expect(surface).not.toHaveAttribute('data-selected');
	await page.getByRole('button', { name: 'Reset view' }).click();
	await expect(surface).toHaveAttribute('data-view', start);
});

test('strips can be hidden; adding a screw goes back to the flat map', async ({ page }) => {
	await importText(page, OVERLAPPING);
	await option(page, 'Tape').check();
	await show3d(page);
	const legend = page.locator('#legend');
	await expect(legend).toContainText('planned strip');
	await page.getByRole('checkbox', { name: 'Strips' }).uncheck();
	await expect(canvas(page)).toHaveAttribute('data-levels', '');
	await expect(legend).not.toContainText(/planned strip|placed/);
	await page.locator('#bNext').click();
	await expect(canvas(page)).toHaveAttribute('data-levels', /^2:/);
	await expect(legend).toContainText('planned strip');
	await openDetails(bedCard(page));
	await page.locator('#bScrewMap').click();
	await expect(page.locator('#bed')).toBeVisible();
});

test('starting over while in 3D leaves an empty bed', async ({ page }) => {
	await importText(page, OVERLAPPING);
	await show3d(page);
	await page.locator('#bStartOver').click();
	await expect(canvas(page)).toHaveAttribute('data-surface', '0');
	await expect(page.locator('.bed3d .empty')).toBeVisible();
});

test('a lost graphics context offers to try again or go back', async ({ page }) => {
	await importText(page, OVERLAPPING);
	await show3d(page);
	const lose = () =>
		canvas(page).evaluate((element: HTMLCanvasElement) =>
			element.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext()
		);
	await lose();
	await expect(page.locator('.bed3d [role=alert]')).toContainText('The 3D view stopped');
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(canvas(page)).toHaveAttribute('data-ready');
	await lose();
	await page.getByRole('button', { name: 'Back to 2D' }).click();
	await expect(page.locator('#bed')).toBeVisible();
});

test('without WebGL it says so and offers 2D', async ({ page }) => {
	await page.addInitScript(() => {
		const original = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
			return type.startsWith('webgl') ? null : original.call(this, type);
		} as typeof original;
	});
	await page.reload();
	await importText(page, OVERLAPPING);
	await option(page, '3D').check();
	await expect(page.locator('.bed3d [role=alert]')).toContainText('WebGL');
	await page.getByRole('button', { name: 'Back to 2D' }).click();
	await expect(page.locator('#bed')).toBeVisible();
});

/** Labels over the canvas that stick out of the stage. */
const clipped = (page: Page) =>
	page.locator('.bed3d .stage').evaluate((stage) => {
		const box = stage.getBoundingClientRect();
		const labels = [...stage.querySelectorAll('.over > span')];
		const out = labels.filter((label) => {
			const { left, right, top, bottom } = label.getBoundingClientRect();
			return (
				left < box.left - 0.5 ||
				right > box.right + 0.5 ||
				top < box.top - 0.5 ||
				bottom > box.bottom + 0.5
			);
		});
		return { count: labels.length, out: out.map((label) => label.textContent!.trim()) };
	});

test.describe('phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('every label stays whole inside the view, also after turning and zooming', async ({
		page
	}) => {
		await readExample(page);
		await show3d(page);
		const check = async () => {
			const { count, out } = await clipped(page);
			expect(count).toBeGreaterThan(0);
			expect(out).toEqual([]);
		};
		await check();
		for (const name of ['Turn left', 'Zoom in', 'Turn right', 'Tilt: look from lower down'])
			for (let i = 0; i < 3; i++) {
				await page.getByRole('button', { name }).tap();
				await check();
			}
	});

	test('with a strip selected only its number is shown', async ({ page }) => {
		await readExample(page);
		await show3d(page);
		const numbers = page.locator('.bed3d .number');
		expect(await numbers.count()).toBeGreaterThan(5);
		await page.locator('#bSelStart').tap();
		await expect(numbers).toHaveText(['1']);
	});

	test('one finger scrolls the page, two turn the bed, a tap selects', async ({ page }) => {
		await importText(page, OVERLAPPING);
		await option(page, 'Tape').check();
		await show3d(page);
		const surface = canvas(page);
		await expect(surface).toHaveCSS('touch-action', 'pan-x pan-y');
		await expect(page.getByText('one finger scrolls the page')).toBeVisible();
		await surface.scrollIntoViewIfNeeded();
		const box = (await surface.boundingBox())!;
		const session = await page.context().newCDPSession(page);
		const touch = (type: string, points: [number, number][]) =>
			session.send('Input.dispatchTouchEvent', {
				type: type as 'touchStart',
				touchPoints: points.map(([x, y], id) => ({ x, y, id }))
			});
		const middle = box.y + box.height / 2;
		const start = (await surface.getAttribute('data-view'))!;
		const scrolled = () => page.evaluate(() => window.scrollY);
		const before = await scrolled();
		await touch('touchStart', [[100, middle]]);
		for (let dy = 20; dy <= 200; dy += 20) await touch('touchMove', [[100, middle - dy]]);
		await touch('touchEnd', []);
		await expect.poll(scrolled).toBeGreaterThan(before + 100);
		await expect(surface).toHaveAttribute('data-view', start);
		await surface.scrollIntoViewIfNeeded();
		const y = (await surface.boundingBox())!.y + box.height / 2;
		await touch('touchStart', [
			[100, y],
			[200, y]
		]);
		for (let dx = 10; dx <= 60; dx += 10)
			await touch('touchMove', [
				[100 + dx, y],
				[200 + dx, y]
			]);
		await touch('touchEnd', []);
		await expect(surface).not.toHaveAttribute('data-view', start);
		await number(page, '4').tap({ force: true });
		await expect(page.locator('#stepTxt')).toHaveText('Strip 4 · 3 left to place');
	});
});
