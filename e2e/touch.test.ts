/** @module The app on a phone: walking through the plan by touch, and the size of the targets. */
import type { Page } from '@playwright/test';
import {
	bedCard,
	connect,
	importText,
	measureGrid,
	openDetails,
	sessionCard
} from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

/**
 * @returns Every visible control that is too small for a finger, and every pair of hit areas that
 * overlap. A radio or checkbox counts by its label row; a term inside a sentence needs only 24 px.
 */
const audit = (page: Page) =>
	page.evaluate(() => {
		window.scrollTo(0, 0);
		const targets = [
			...document.querySelectorAll(
				'button, input, select, textarea, summary, header a, footer a, label:has(> input)'
			)
		]
			.filter((e) => !e.matches('[type=file], [type=radio], [type=checkbox]'))
			.filter((e) => !e.matches('label:not(:has(> [type=radio], > [type=checkbox]))'))
			.filter((e) => e.checkVisibility())
			.map((e) => ({
				name: e.id || e.getAttribute('aria-label') || e.textContent!.trim().slice(0, 30),
				term: e.matches('summary.term, button.ref'),
				square: e.matches('details.i > summary:not(.term), header a'),
				box: e.getBoundingClientRect()
			}));
		const small = targets
			.filter(({ term, square, box }) => {
				const least = term ? 24 : 44;
				return box.height < least - 0.5 || (square && box.width < least - 0.5);
			})
			.map(({ name, box }) => `${name}: ${box.width} × ${box.height}`);
		// Terms are part of their sentence, so only the other targets must keep apart.
		const solid = targets.filter(({ term }) => !term);
		const overlaps = solid.flatMap((a, i) =>
			solid
				.slice(i + 1)
				.filter(
					(b) =>
						Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 0.5 &&
						Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 0.5
				)
				.map((b) => `${a.name} / ${b.name}`)
		);
		return { count: targets.length, small, overlaps };
	});

const openAll = async (page: Page) => {
	await openDetails(bedCard(page));
	await openDetails(sessionCard(page));
	for (const id of [
		'#logBox',
		'#ownMesh',
		'#step1 details.sub:has(#s_nx)',
		'#step2 details.sub:has(#s_W)',
		'#step2 details.sub details.sub'
	])
		await openDetails(page.locator(id));
};

test.describe('phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('the whole plan is placed from the panel, without scrolling', async ({ page }) => {
		await page.goto('/');
		await page.locator('#bMeshExample').tap();
		await page.locator('#bMeshRead').tap();
		const panel = page.locator('#stripPanel');
		await expect(panel.locator('#bSelUndo')).toHaveCount(0);
		const strips = await page.locator('#plannedList .piece').count();
		expect(strips).toBeGreaterThan(1);
		await page.evaluate(() => window.scrollTo(0, 0));
		await panel.getByRole('button', { name: 'Start with strip 1' }).tap();
		await expect(panel).toContainText(/\d+ × \d+ mm, runs/);
		await expect(panel).toContainText('mm from LEFT');
		const step = page.locator('#stepTxt');
		for (let number = 1; number <= strips; number++) {
			await expect(step).toHaveText(`Strip ${number} · ${strips - number + 1} left to place`);
			await expect(page.locator('#bed')).toBeInViewport({ ratio: 1 });
			await expect(panel.locator('#bSelPlaced')).toBeInViewport({ ratio: 1 });
			await panel.locator('#bSelPlaced').tap();
		}
		await expect(panel).toContainText('All strips placed. Next: put the sheet back');
		await expect(panel.locator('#bSelPlaced, #bSelStart')).toHaveCount(0);
		expect(await page.evaluate(() => window.scrollY)).toBe(0);

		const stepBack = async () => {
			for (let number = strips; number; number--) {
				await page.locator('#bPrev').tap();
				await expect(step).toHaveText(new RegExp(`^Placed ✓([0-9]+,)*${number}(,[0-9]+)*$`));
			}
		};
		await stepBack();
		await page.reload();
		await stepBack();
	});

	test('a strip marked by mistake is undone from the panel', async ({ page }) => {
		await page.goto('/');
		await importText(page, OVERLAPPING);
		await page.locator('#bSelStart').tap();
		await page.locator('#bSelPlaced').tap();
		await expect(page.locator('#stepTxt')).toHaveText('Strip 3 · 2 left to place');
		await page.getByRole('button', { name: 'Undo ✓2' }).tap();
		await expect(page.locator('#stepTxt')).toHaveText('Strip 2 · 3 left to place');
		await expect(page.locator('#stripPanel')).toContainText('40 mm from LEFT');
		await expect(page.locator('#placedList .piece')).toHaveCount(1);
		await expect(page.locator('#bSelUndo')).toHaveCount(0);
	});

	test('the step tracker names the current step only', async ({ page }) => {
		await page.goto('/');
		await importText(page, OVERLAPPING);
		await expect(page.locator('#steps li.current .name')).toBeVisible();
		await expect(page.locator('#steps li:not(.current) .name:visible')).toHaveCount(0);
	});

	test('targets are big enough and apart', async ({ page, printer }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Printer address' }).tap();
		await connect(page, printer);
		await page.locator('#bHome').tap();
		await expect(page.locator('#connText')).toContainText('homed xyz');
		await measureGrid(page);
		await openAll(page);
		await page.locator('#bScrewAdd').tap();
		await page.locator('#bSelStart').tap();
		await page.locator('#bSelPlaced').tap();
		await page.locator('#bSelPlaced').tap();
		await expect(page.locator('#bSelUnmarkAll')).toBeVisible();
		await expect(page.locator('#bStartOver')).toBeVisible();
		await openDetails(page.locator('#placedList .piece details').first());
		const { count, small, overlaps } = await audit(page);
		expect(count).toBeGreaterThan(50);
		expect(small).toEqual([]);
		expect(overlaps).toEqual([]);
		await page.getByRole('radio', { name: '3D', exact: true }).check();
		await expect(page.locator('#bed3d')).toHaveAttribute('data-ready');
		const in3d = await audit(page);
		expect(in3d.small).toEqual([]);
		expect(in3d.overlaps).toEqual([]);
		const fonts = await page
			.locator('input:not([type=radio], [type=checkbox], [type=file]), select, textarea')
			.evaluateAll((all) => all.map((e) => parseFloat(getComputedStyle(e).fontSize)));
		expect(Math.min(...fonts)).toBeGreaterThanOrEqual(16);
		await page.getByRole('button', { name: 'Printer address' }).tap();
		expect((await page.locator('header').boundingBox())!.height).toBeLessThan(50);
	});
});

test('with a mouse no control is under 24 px', async ({ page }) => {
	await page.goto('/');
	await importText(page, OVERLAPPING);
	await openAll(page);
	const small = await page
		.locator('button, select, summary:not(.term), header a, footer a, label:has(> [type=radio])')
		.evaluateAll((all) =>
			all
				.filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 23.5)
				.map((e) => e.outerHTML.slice(0, 80))
		);
	expect(small).toEqual([]);
});
