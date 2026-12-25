/** @module Both pages at many sizes, on both builds: nothing sticks out, is cut off or is covered. */
import type { Page } from '@playwright/test';
import { bedCard, connect, hoverMap, importText, openDetails, sessionCard } from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

type Density = { density(ratio: number): void };

/** From 400 % zoom on a laptop to a 4K screen, with phones held both ways. */
const SIZES = [
	[320, 256],
	[320, 700],
	[390, 844],
	[667, 375],
	[768, 1024],
	[1000, 700],
	[1440, 900],
	[2560, 1440]
];

const resize = async (page: Page, width: number, height: number) => {
	await page.setViewportSize({ width, height });
	// Canvases repaint in the frame after the one that sees the new size.
	await page.evaluate(
		() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
	);
};

/**
 * @returns What sticks out of the window or its card, is cut off, has text wider than itself, or
 * lies on another control. Data tables and the log may scroll inside their own box.
 */
const faults = (page: Page, scrollers = '#gridHist, #fitInfo, #log') =>
	page.evaluate((scrollers) => {
		const found: string[] = [];
		const root = document.documentElement;
		if (root.scrollWidth > root.clientWidth) found.push('the page scrolls sideways');
		const name = (e: Element) =>
			`${e.tagName.toLowerCase()}#${e.id} ${e.textContent!.trim().slice(0, 30)}`;
		const elements = [...document.body.querySelectorAll('*')].filter(
			(e) =>
				e.checkVisibility() &&
				!e.closest(`.sr-only, .katex-mathml, svg *, details.i > div, ${scrollers}`) &&
				!e.matches('option, br')
		);
		for (const e of elements) {
			const box = e.getBoundingClientRect();
			if (box.width <= 1) continue;
			let limit = { left: 0, right: root.clientWidth };
			const card = e.parentElement!.closest('.card, section, nav, header');
			if (card) limit = card.getBoundingClientRect();
			for (let up = e.parentElement; up && up !== document.body; up = up.parentElement)
				if (getComputedStyle(up).overflowX !== 'visible') {
					const inner = up.getBoundingClientRect();
					if (box.right > inner.right + 1) limit = inner;
					break;
				}
			if (box.left < limit.left - 1 || box.right > limit.right + 1)
				found.push(`sticks out: ${name(e)}`);
			if (e.matches('button, summary, h1, h2, h3') && e.scrollWidth > e.clientWidth + 1)
				found.push(`text too wide: ${name(e)}`);
		}
		const controls = elements
			.filter((e) => e.matches('button, select, summary:not(.term), input, header a'))
			.filter((e) => !e.matches('button.ref, [type=radio], [type=checkbox]'))
			.map((e) => ({ e, box: e.getBoundingClientRect(), bar: !!e.closest('header') }))
			.filter(({ box }) => box.width > 1);
		controls.forEach((a, i) => {
			for (const b of controls.slice(i + 1))
				if (
					// The sticky header lies over whatever has scrolled under it.
					a.bar === b.bar &&
					!a.e.contains(b.e) &&
					Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1 &&
					Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1
				)
					found.push(`overlap: ${name(a.e)} / ${name(b.e)}`);
		});
		return found;
	}, scrollers);

async function atEverySize(page: Page) {
	for (const [width, height] of SIZES) {
		await resize(page, width, height);
		expect.soft(await faults(page), `at ${width}×${height}`).toEqual([]);
	}
}

const example = async (page: Page) => {
	await page.locator('#bMeshExample').click();
	await page.locator('#bMeshRead').click();
	await expect(page.locator('#plannedList .piece').first()).toBeVisible();
};

async function openAll(page: Page) {
	await openDetails(bedCard(page));
	await openDetails(sessionCard(page));
	for (const id of ['#logBox', '#step2 details.sub:has(#s_W)', '#step2 details.sub details.sub'])
		await openDetails(page.locator(id));
	await page.locator('#bScrewAdd').click();
	await page.locator('input[data-i="0"][data-f="name"]').fill('front left corner screw');
}

const STATES: Record<string, (page: Page) => Promise<void>> = {
	'as first opened': async () => {},
	'with every card open and a strip selected': async (page) => {
		await example(page);
		await openAll(page);
		await page.locator('#bSelStart').click();
	},
	'in 3D': async (page) => {
		await example(page);
		await page.getByRole('radio', { name: '3D', exact: true }).check();
		await expect(page.locator('#bed3d')).toHaveAttribute('data-ready');
	}
};

for (const [state, reach] of Object.entries(STATES))
	test(`the planner fits every size ${state}`, async ({ page }) => {
		await page.goto('/');
		await reach(page);
		await atEverySize(page);
	});

test('the help page fits every size, its formulas and plot readable', async ({ page }) => {
	await page.goto('/help');
	await atEverySize(page);
	await resize(page, 320, 700);
	for (const link of await page.getByRole('navigation', { name: 'Contents' }).locator('a').all())
		expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(24);
	const scrolling = await page
		.locator('.formula .katex-display')
		.evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).length);
	expect(scrolling).toBe(0);
	const smallest = await page
		.locator('svg:has(#rise)')
		.evaluate(
			(svg: SVGSVGElement) => parseFloat(getComputedStyle(svg).fontSize) * svg.getScreenCTM()!.a
		);
	expect(smallest).toBeGreaterThan(9);
});

// One build is enough for these; the hosted project leaves them out.
test.describe('once @app', () => {
	test.describe('touch', () => {
		test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });

		test('bigger targets still fit the narrowest phone', async ({ page }) => {
			await page.goto('/');
			await example(page);
			await openAll(page);
			expect(await faults(page)).toEqual([]);
			await page.getByRole('radio', { name: '3D', exact: true }).check();
			const remove = page.getByRole('button', { name: 'Delete screw 1' });
			expect((await remove.boundingBox())!.width).toBeGreaterThanOrEqual(44);
			// On the same line as the fields, not under them; read together, as the map above still resizes.
			const row = page.locator('#screwTable tbody tr').first();
			for (const width of [320, 390]) {
				await resize(page, width, 844);
				await expect
					.poll(() =>
						row.evaluate((tr) => {
							const field = tr.querySelector('input[data-f="name"]')!.getBoundingClientRect();
							return tr.querySelector('button')!.getBoundingClientRect().top < field.bottom;
						})
					)
					.toBe(true);
			}
			const turn = page.getByRole('button', { name: 'Turn left' });
			expect((await turn.boundingBox())!.width).toBeGreaterThanOrEqual(44);
			await page.goto('/help');
			const back = page.getByRole('link', { name: 'Back to the planner' });
			expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
		});
	});

	test('a locked step name is grey but readable on white', async ({ page }) => {
		await page.goto('/');
		const contrast = await page
			.locator('#steps li.locked button')
			.first()
			.evaluate((button) => {
				const [r, g, b] = getComputedStyle(button)
					.color.match(/\d+/g)!
					.map((value) => {
						const c = Number(value) / 255;
						return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
					});
				return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
			});
		expect(contrast).toBeGreaterThanOrEqual(4.5);
	});

	test('the strip tooltip stays inside a narrow map', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await page.goto('/');
		await importText(page, OVERLAPPING);
		await hoverMap(page, 70, 90);
		const outside = await page.locator('#tip').evaluate((tip) => {
			const box = tip.getBoundingClientRect();
			const map = tip.parentElement!.getBoundingClientRect();
			return Math.max(map.left - box.left, box.right - map.right);
		});
		expect(outside).toBeLessThanOrEqual(0.5);
	});

	test('a wide strip panel sets its figures side by side', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto('/');
		await example(page);
		await page.locator('#bSelStart').click();
		const columns = await page
			.locator('#stripPanel tr')
			.evaluateAll((rows) => new Set(rows.map((row) => row.getBoundingClientRect().x)).size);
		expect(columns).toBeGreaterThan(1);
	});

	test('text follows the size chosen in the browser', async ({ page }) => {
		await page.goto('/');
		const sizes = () =>
			Promise.all(
				['body', 'h2'].map((selector) =>
					page
						.locator(selector)
						.first()
						.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
				)
			);
		const usual = await sizes();
		await page.addStyleTag({ content: 'html { font-size: 32px }' });
		expect(await sizes()).toEqual(usual.map((size) => 2 * size));
	});

	test('doubled text still fits the narrowest phone', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await page.goto('/');
		await page.addStyleTag({ content: 'html { font-size: 32px }' });
		await example(page);
		await openAll(page);
		await page.locator('#bSelStart').click();
		// At this size the screw table is a data table like the others.
		expect(await faults(page, '#gridHist, #fitInfo, #log, #screwTable')).toEqual([]);
	});

	test('a very wide bed stays inside the map card', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await page.goto('/');
		await importText(page, OVERLAPPING);
		await openDetails(bedCard(page));
		// Wide enough to overflow at the smallest scale of old, shallow enough to plan quickly.
		for (const [id, value] of [
			['#s_BW', '500'],
			['#s_BD', '100']
		]) {
			await page.locator(id).fill(value);
			await page.locator(id).blur();
		}
		await expect
			.poll(() =>
				page.locator('#bed').evaluate((bed) => bed.clientWidth - bed.parentElement!.clientWidth)
			)
			.toBeLessThanOrEqual(0);
	});

	test('the maps are repainted sharp when only the screen density changes', async ({ page }) => {
		// Emulation changes the ratio without the event a browser sends, so send that too.
		await page.addInitScript(() => {
			const real = window.matchMedia.bind(window);
			let watched: EventTarget[] = [];
			window.matchMedia = (query) => {
				if (!query.startsWith('(resolution')) return real(query);
				const list = new EventTarget();
				watched.push(list);
				return list as MediaQueryList;
			};
			(window as never as Density).density = (ratio) => {
				Object.defineProperty(window, 'devicePixelRatio', { value: ratio, configurable: true });
				const lists = watched;
				watched = [];
				for (const list of lists) list.dispatchEvent(new Event('change'));
			};
		});
		await page.goto('/');
		await importText(page, OVERLAPPING);
		for (const ratio of [2, 1.25]) {
			await page.evaluate((ratio) => (window as never as Density).density(ratio), ratio);
			await expect
				.poll(() =>
					page
						.locator('#bed')
						.evaluate((bed: HTMLCanvasElement) => bed.width / parseFloat(bed.style.width))
				)
				.toBeCloseTo(ratio, 2);
		}
		await page.getByRole('radio', { name: '3D', exact: true }).check();
		await expect(page.locator('#bed3d')).toHaveAttribute('data-ready');
		await page.evaluate(() => (window as never as Density).density(2));
		await expect
			.poll(() =>
				page.locator('#bed3d').evaluate((bed: HTMLCanvasElement) => bed.width / bed.clientWidth)
			)
			.toBeCloseTo(2, 1);
	});

	test('an explanation taller than the window scrolls inside it', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 256 });
		await page.goto('/');
		await page.getByLabel('About bed meshes').click();
		await expect(page.locator('.meshInput details.i > div')).toBeInViewport({ ratio: 1 });
	});

	test('a short wide window lets the map column scroll with the page', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 400 });
		await page.goto('/');
		const top = async () => (await page.locator('#left').boundingBox())!.y;
		const before = await top();
		await page.evaluate(() => window.scrollTo(0, 200));
		expect(await top()).toBeCloseTo(before - 200, 0);
	});

	test('a phone held sideways keeps the header low while probing', async ({ page, printer }) => {
		await page.setViewportSize({ width: 667, height: 375 });
		await page.goto('/');
		await page.getByRole('button', { name: 'Printer address' }).click();
		await connect(page, printer);
		await page.getByRole('button', { name: 'Printer address' }).click();
		printer.holdProbes();
		await page.locator('#bHome').click();
		await page.locator('#bGrid').click();
		await expect(page.locator('#bStop')).toBeVisible();
		expect((await page.locator('header').boundingBox())!.height).toBeLessThan(375 * 0.3);
	});

	test('a long message from the printer wraps instead of widening the page', async ({
		page,
		printer
	}) => {
		await page.goto('/');
		await connect(page, printer);
		printer.update({ webhooks: { state: 'error', state_message: 'Error_'.repeat(60) } });
		await expect(page.locator('#klipperProblem')).toContainText('Error_');
		await atEverySize(page);
	});
});
