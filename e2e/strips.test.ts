import type { Page } from '@playwright/test';
import { clickMap, hoverMap, importText, onMap, placeNext, readExample } from './support/app.ts';
import {
	CROSSED_DIMENSION,
	CROSSED_GUIDE,
	DIMENSION_SCREW,
	DIMENSION_STRIPS,
	OVERLAPPING
} from './support/session.ts';
import { expect, test } from './support/test.ts';

const stepText = (page: Page) => page.locator('#stepTxt');
const scroll = (page: Page) =>
	page.evaluate(() => [window.scrollX, window.scrollY, document.querySelector('#left')!.scrollTop]);

test.beforeEach(async ({ page }) => {
	await page.goto('/');
	await importText(page, OVERLAPPING);
	await expect(stepText(page)).toHaveText('3 strip(s) to place');
});

test('hover shows the figures of the strip on top', async ({ page }) => {
	const tip = page.locator('#tip');
	await hoverMap(page, 70, 90);
	await expect(tip).toContainText('Strip 2 · 3 left to place');
	await expect(tip).toContainText('40 mm from LEFT');
	await hoverMap(page, 120, 90);
	await expect(tip).toContainText('Strip 3 · 3 left to place');
	await hoverMap(page, 50, 90);
	await expect(tip).toContainText('Strip 2 · 3 left to place');
	await hoverMap(page, 20, 90);
	await expect(tip).toContainText('Placed ✓1');
	await page.mouse.move(2, 2);
	await expect(tip).toBeHidden();
});

test('a ruler distance never covers a strip number', async ({ page }) => {
	await importText(page, CROSSED_GUIDE);
	await expect(stepText(page)).toHaveText('2 strip(s) to place');
	await hoverMap(page, 200, 84);
	await expect(page.locator('#bed')).toHaveAttribute('data-labels', /180 mm/);
	const { strips, guides } = JSON.parse((await page.locator('#bed').getAttribute('data-labels'))!);
	expect(strips).toHaveLength(2);
	expect(guides.map((guide: { text: string }) => guide.text)).toEqual(['180 mm', '60 mm']);
	for (const a of guides)
		for (const b of strips) {
			const apart =
				a.left + a.width <= b.left ||
				b.left + b.width <= a.left ||
				a.top + a.height <= b.top ||
				b.top + b.height <= a.top;
			expect(apart, `${a.text} covers a strip number`).toBe(true);
		}
});

interface Painted {
	left: number;
	top: number;
	width: number;
	height: number;
	text?: string;
}

const apart = (a: Painted, b: Painted) =>
	a.left + a.width <= b.left ||
	b.left + b.width <= a.left ||
	a.top + a.height <= b.top ||
	b.top + b.height <= a.top;

const painted = async (
	page: Page
): Promise<Record<'strips' | 'guides' | 'dimensions', Painted[]>> =>
	JSON.parse((await page.locator('#bed').getAttribute('data-labels'))!);

// Lengths along the back side, then the right side.
const SIZES = [
	['48 mm', '24 mm'],
	['24 mm', '48 mm'],
	['220 mm', '48 mm'],
	['48 mm', '180 mm'],
	['48 mm', '48 mm'],
	['24 mm', '24 mm']
];

for (const width of [320, 390, 1440])
	test(`selected dimensions cover no other label at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await importText(page, DIMENSION_STRIPS);
		await expect(stepText(page)).toHaveText('6 strip(s) to place');
		expect((await painted(page)).dimensions).toEqual([]);
		for (const [index, sizes] of SIZES.entries()) {
			await page.locator('#bNext').click();
			await expect(stepText(page)).toContainText(`Strip ${index + 1}`);
			const { strips, guides, dimensions } = await painted(page);
			const texts = dimensions.map((label) => label.text);
			// A narrow map may have no room for one; a wide one has room for both.
			// Strip 5's number leaves the back length of strip 2 nowhere to go.
			if (width === 1440) expect(texts).toEqual(index === 1 ? ['48 mm'] : sizes);
			else {
				expect(texts.length).toBeGreaterThan(0);
				for (const text of texts) expect(sizes).toContain(text);
			}
			const canvas = (await page.locator('#bed').boundingBox())!;
			const screw = await onMap(page, DIMENSION_SCREW.x, DIMENSION_SCREW.y);
			const marker = {
				left: screw.x - 9,
				top: screw.y - 9,
				width: 18,
				height: 18,
				text: 'the screw'
			};
			for (const [i, a] of dimensions.entries()) {
				expect(a.left, a.text).toBeGreaterThanOrEqual(0);
				expect(a.top, a.text).toBeGreaterThanOrEqual(0);
				expect(a.left + a.width, a.text).toBeLessThanOrEqual(canvas.width);
				expect(a.top + a.height, a.text).toBeLessThanOrEqual(canvas.height);
				for (const b of [...strips, ...guides, marker, ...dimensions.slice(0, i)])
					expect(apart(a, b), `strip ${index + 1}: ${a.text} covers ${b.text}`).toBe(true);
			}
		}
		await page.keyboard.press('Escape');
		expect((await painted(page)).dimensions).toEqual([]);
	});

test('a dimension line stops at a strip number', async ({ page }) => {
	await importText(page, CROSSED_DIMENSION);
	await expect(stepText(page)).toHaveText('2 strip(s) to place');
	await page.locator('#bNext').click();
	const { strips, dimensions } = await painted(page);
	const line = dimensions[1].left + dimensions[1].width / 2;
	const number = strips.find((label) => label.left < line && line < label.left + label.width);
	expect(number, 'the line runs past a number').toBeTruthy();
	// The darkest pixel of the number where the line would cross it; black has no bright channel.
	const brightest = await page.locator('#bed').evaluate(
		(canvas: HTMLCanvasElement, { x, y }) => {
			const ratio = canvas.width / canvas.clientWidth;
			const { data } = canvas
				.getContext('2d')!
				.getImageData((x - 1) * ratio, y * ratio, 2 * ratio, 1);
			return Math.min(
				...Array.from({ length: data.length / 4 }, (_, i) =>
					Math.max(...data.slice(4 * i, 4 * i + 3))
				)
			);
		},
		{ x: line, y: number!.top + number!.height / 2 }
	);
	expect(brightest).toBeGreaterThan(170);
});

test('click selects, arrows step from anywhere, Escape clears', async ({ page }) => {
	await clickMap(page, 120, 90);
	await expect(stepText(page)).toHaveText('Strip 3 · 3 left to place');
	await page.keyboard.press('ArrowLeft');
	await expect(stepText(page)).toHaveText('Strip 2 · 3 left to place');
	await page.keyboard.press('ArrowLeft');
	await expect(stepText(page)).toHaveText('Placed ✓1');
	await page.keyboard.press('ArrowDown');
	await expect(stepText(page)).toHaveText('Strip 2 · 3 left to place');
	await page.getByRole('heading', { level: 1 }).click();
	await page.keyboard.press('ArrowRight');
	await expect(stepText(page)).toHaveText('Strip 3 · 3 left to place');

	await page.locator('#host').click();
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowRight');
	await expect(stepText(page)).toHaveText('Strip 3 · 3 left to place');

	await page.keyboard.press('Escape');
	await expect(stepText(page)).toHaveText('3 strip(s) to place');
	await page.locator('#bNext').click();
	await expect(stepText(page)).toHaveText('Strip 2 · 3 left to place');
	await page.locator('#bPrev').click();
	await expect(stepText(page)).toHaveText('Placed ✓1');
});

test('the panel describes the selection, its overlaps, and Mark placed moves on', async ({
	page
}) => {
	const panel = page.locator('#stripPanel');
	await expect(panel).toContainText('tap a strip');
	await clickMap(page, 70, 90);
	await expect(panel).toContainText('Strip 2 · 3 left to place');
	await expect(panel).toContainText('100 × 48 mm, runs left ↔ right');
	await expect(panel).toContainText('front side');
	await expect(panel).toContainText('sticks on top of ✓1');
	await expect(panel).toContainText('3 goes on top later');
	await page.keyboard.press('ArrowLeft');
	await expect(panel).toContainText('2 goes on top later');
	await expect(panel.locator('#bSelPlaced')).toBeHidden();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await expect(panel).toContainText('sticks on top of 2');

	await page.keyboard.press('ArrowLeft');
	await panel.locator('#bSelPlaced').click();
	await expect(stepText(page)).toHaveText('Strip 3 · 2 left to place');
	await expect(panel).toContainText('left side100 mm');
	await expect(page.locator('#placedList .piece')).toHaveCount(2);
});

test('selecting never scrolls the page', async ({ page }) => {
	const card = page.locator('#plannedList .piece').nth(2);
	await card.scrollIntoViewIfNeeded();
	const before = await scroll(page);
	expect(before[1]).toBeGreaterThan(0);
	await card.locator('.num').click();
	await expect(stepText(page)).toHaveText('Strip 4 · 3 left to place');
	await card.locator('.where').click();
	await expect(stepText(page)).toHaveText('3 strip(s) to place');
	await card.locator('.where').click();
	for (const key of ['ArrowRight', 'ArrowDown', 'ArrowUp']) await page.keyboard.press(key);
	await expect(stepText(page)).toHaveText('Placed ✓1');
	expect(await scroll(page)).toEqual(before);

	await page.locator('#bed').scrollIntoViewIfNeeded();
	const atMap = await scroll(page);
	await clickMap(page, 180, 50);
	await expect(stepText(page)).toHaveText('Strip 4 · 3 left to place');
	expect(await scroll(page)).toEqual(atMap);
});

test('place cards: notes, correcting and removing a placed strip', async ({ page }) => {
	const planned = page.locator('#plannedList .piece');
	await expect(planned.first()).toContainText('sticks on top of ✓1 · 3 goes on top later');
	await placeNext(page);
	await expect(planned).toHaveCount(2);

	const card = page.locator('#placedList .piece').last();
	await expect(card).toContainText('not measured yet');
	await card.locator('summary').click();
	await card.locator('input[data-k="x0"]').fill('45');
	await card.locator('input[data-k="x0"]').press('Tab');
	await expect(card.locator('.where')).toContainText('left 45');

	await card.getByRole('button', { name: 'Peeled off ✓2' }).click();
	await expect(page.locator('#placedList .piece')).toHaveCount(1);
	await expect(planned).toHaveCount(3);
	await expect(planned.first().locator('.num')).toHaveText('2');
});

test('strips are marked placed by the map only, and come off from the top down', async ({
	page
}) => {
	const placed = page.locator('#placedList .piece');
	const peel = page.getByRole('button', { name: /^Peeled off/ });
	await expect(page.locator('#plannedList .piece button:not(.num)')).toHaveText(
		Array(3).fill(/^✓?\d/)
	);
	await placeNext(page);
	await placeNext(page);
	await expect(peel).toHaveText(['Peeled off ✓3']);
	const covered = placed.filter({ hasText: 'under ✓3' });
	await expect(covered).toContainText('first peel off the strips on top');
	await covered.locator('.num').click();
	await expect(page.locator('#stepTxt')).toHaveText('Placed ✓2');
	await expect(page.locator('#bSelUndo')).toHaveCount(0);

	await peel.click();
	await expect(peel).toHaveText(['Peeled off ✓2']);
	await expect(page.locator('#bSelUndo')).toHaveText('Undo ✓2');
	await expect(placed).toHaveCount(2);
});

test('one layer peeled off a stack goes back into the plan', async ({ page }) => {
	await page.reload();
	await readExample(page);
	const planned = page.locator('#plannedList .piece');
	const peel = page.getByRole('button', { name: /^Peeled off/ });
	const stack = planned.filter({ hasText: '2 layers stacked' }).first();
	const number = (await stack.locator('.num').innerText()).trim();
	const count = await planned.count();
	await stack.locator('.num').click();
	await page.getByRole('button', { name: 'Mark all 2 placed' }).click();
	await expect(planned).toHaveCount(count - 1);

	await expect(peel).toHaveText([`Peeled off ✓${number}, layer 2`]);
	await peel.click();
	await expect(planned).toHaveCount(count);
	await expect(page.locator('#placedList .piece')).toHaveCount(1);
	await expect(peel).toHaveText([`Peeled off ✓${number}`]);
	await planned.getByRole('button', { name: `Select strip ${number}`, exact: true }).click();
	await page.getByRole('button', { name: 'Mark placed' }).click();
	await expect(planned).toHaveCount(count - 1);
});

test('sections collapse, and the step tracker opens them again', async ({ page }) => {
	const step = page.locator('#step3');
	const list = page.locator('#plannedList');
	await step.getByText('To place, in order').click();
	await expect(list).toBeHidden();
	await expect(step).toContainText('3 strip(s)');
	await step.getByText('To place, in order').click();
	await expect(list).toBeVisible();

	await step.getByRole('heading', { name: '3. Place tape' }).click();
	await expect(list).toBeHidden();
	await step.locator('.cardInfo summary').click();
	await expect(step.locator('.cardInfo')).toContainText('Smooth, no bubbles');
	await expect(list).toBeHidden();
	await page.locator('#steps [data-step="3"]').click();
	await expect(list).toBeVisible();
});
