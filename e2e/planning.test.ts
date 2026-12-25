/** @module Planning by itself: the page stays responsive, says what it is doing and shows the result. */
import type { Page } from '@playwright/test';
import {
	clickMap,
	connectAndHome,
	hoverMap,
	importText,
	openDetails,
	placeNext,
	readExample,
	sessionCard
} from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

const view = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const busy = (page: Page) => page.locator('#progress');
const rows = (page: Page) => page.locator('#gridHist tbody tr');
const readout = (page: Page) => page.locator('#readout').innerText();

/** Planning waits until the returned function is called: the worker's script does not arrive. */
async function holdPlanning(page: Page) {
	let release = () => {};
	const released = new Promise<void>((resolve) => (release = resolve));
	await page.context().route(/plan-worker/, async (route) => {
		await released;
		await route.continue();
	});
	return release;
}

async function readMesh(page: Page) {
	await page.locator('#bMeshExample').click();
	await page.locator('#bMeshRead').click();
}

test('the mesh is shown at once, then that it is planning, then the prediction', async ({
	page
}) => {
	const release = await holdPlanning(page);
	await page.goto('/');
	await readMesh(page);
	await expect(rows(page)).toHaveCount(1);
	await expect(busy(page)).toHaveText('Planning the tape…');
	// The bar shows only after a moment, so wait for it before looking for its button.
	await expect(busy(page)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Stop after current point' })).toBeHidden();
	await expect(view(page, 'Measured now')).toBeChecked();
	await expect(page.locator('#planStatus')).toContainText('Planning…');
	release();
	await expect(page.locator('#tapeLength')).toBeVisible();
	await expect(view(page, 'Tape')).toBeChecked();
	await expect(busy(page)).toBeHidden();
	await expect(page.locator('#bPlan')).toHaveCount(0);
});

test('an old plan is greyed and cannot be placed from while the new one is made', async ({
	page
}) => {
	await page.goto('/');
	await readExample(page);
	await view(page, 'Measured now').check();
	await page.locator('#bSelStart').click();
	await page.locator('#bSelPlaced').click();
	// Selecting a strip showed where it goes.
	await expect(view(page, 'Tape')).toBeChecked();
	await expect(busy(page)).toBeHidden();

	// Opened again, so that the next plan needs the worker's script anew.
	await page.reload();
	await view(page, 'Measured now').check();
	const release = await holdPlanning(page);
	await openDetails(page.locator('#step2 details.sub:has(#s_W)'));
	await page.getByRole('radio', { name: /^Least tape/ }).check();
	await expect(busy(page)).toHaveText('Planning the tape…');
	await expect(page.locator('#stripPanel')).toContainText('Old plan');
	await expect(page.locator('#step2 .next')).toHaveText('Next: wait for the new plan.');
	await page.locator('#bNext').click();
	await expect(page.locator('#bSelPlaced')).toBeDisabled();
	// Grey, so that it is not taken for the new plan.
	await expect(page.locator('#stripPanel')).toHaveCSS('border-left-color', 'rgb(136, 136, 136)');
	await onlyPlaced(page).check();
	await expect(onlyPlaced(page)).toBeChecked();

	release();
	// The new plan is shown with its strips.
	await expect(onlyPlaced(page)).not.toBeChecked();
	await expect(page.locator('#stripPanel')).toContainText('have changed');
	await expect(page.locator('#stripPanel')).not.toContainText('Old plan');
	await expect(view(page, 'Tape')).toBeChecked();
});

const drawn = async (page: Page) =>
	JSON.parse((await page.locator('#bed').getAttribute('data-labels'))!).strips.length;
const onlyPlaced = (page: Page) => page.getByRole('checkbox', { name: 'Only placed tape' });

test('the measured map has no tape, and selecting a strip shows it in the tape view', async ({
	page
}) => {
	await page.goto('/');
	await importText(page, OVERLAPPING);
	await view(page, 'Tape').check();
	await expect.poll(() => drawn(page)).toBe(4);
	await view(page, 'Measured now').check();
	await expect.poll(() => drawn(page)).toBe(0);
	await expect(onlyPlaced(page)).toHaveCount(0);
	// Pointing draws nothing and stays here.
	await page.locator('#plannedList .piece').first().hover();
	await expect(view(page, 'Measured now')).toBeChecked();
	await expect.poll(() => drawn(page)).toBe(0);
	// Neither does a click where a strip would be.
	await clickMap(page, 120, 90);
	await expect(page.locator('#stepTxt')).toHaveText('3 strip(s) to place');

	for (const select of [
		() => page.locator('#plannedList .piece').first().click(),
		() => page.keyboard.press('ArrowRight'),
		() => page.locator('#bNext').click()
	]) {
		await view(page, 'Measured now').check();
		await select();
		await expect(view(page, 'Tape')).toBeChecked();
	}

	// Picking the strip that is selected already shows it, rather than clearing the selection.
	const first = page.locator('#plannedList .piece').first();
	await first.click();
	await view(page, 'Measured now').check();
	await first.click();
	await expect(view(page, 'Tape')).toBeChecked();
});

test('clearing the bed goes back to "Measured now", also with nothing on it', async ({ page }) => {
	await page.goto('/');
	await view(page, 'Tape').check();
	await onlyPlaced(page).check();
	await openDetails(sessionCard(page));
	await page.getByRole('button', { name: 'Reset everything…' }).click();
	await expect(view(page, 'Measured now')).toBeChecked();
	await view(page, 'Tape').check();
	await expect(onlyPlaced(page)).not.toBeChecked();
});

test('only placed tape shows the placed strips and any selected planned one', async ({ page }) => {
	await page.goto('/');
	await importText(page, OVERLAPPING);
	await view(page, 'Tape').check();
	const legend = page.locator('#legend');
	await expect(legend).toContainText('planned strip');
	await onlyPlaced(page).check();
	await expect.poll(() => drawn(page)).toBe(1);
	await expect(legend).toContainText('placed');
	await expect(legend).not.toContainText('planned strip');
	// Stepping reaches the hidden strips too, without leaving the view.
	await page.locator('#bNext').click();
	await expect.poll(() => drawn(page)).toBe(2);
	await expect(legend).toContainText('planned strip');
	await expect(onlyPlaced(page)).toBeChecked();
	await page.keyboard.press('Escape');
	await expect.poll(() => drawn(page)).toBe(1);
	// Pointing at a hidden strip in the list shows it too.
	await page.locator('#plannedList .piece').last().hover();
	await expect.poll(() => drawn(page)).toBe(2);
});

test('it says why only placed tape shows nothing before the first strip', async ({ page }) => {
	await page.goto('/');
	await readExample(page);
	await onlyPlaced(page).check();
	await expect(page.locator('#mapHint')).toContainText('No strip is marked placed yet');
	await expect.poll(() => drawn(page)).toBe(0);
	await onlyPlaced(page).uncheck();
	await expect(page.locator('#mapHint')).toBeEmpty();
});

test('the tape view stays when the last planned strip is placed', async ({ page }) => {
	await page.goto('/');
	await readExample(page);
	const left = page.locator('#plannedList .piece');
	while (await left.count()) {
		await placeNext(page);
		await expect(busy(page)).toBeHidden();
	}
	await expect(view(page, 'Tape')).toBeChecked();
	await expect.poll(() => drawn(page)).toBeGreaterThan(0);
});

test('each view shows its own heights, in 2D and 3D', async ({ page }) => {
	const session = JSON.parse(OVERLAPPING);
	// One strip over the middle of the bed to stick on, one in the front left corner to leave.
	const file = {
		...session,
		placed: [],
		planned: [
			{ id: 1, x0: 90, x1: 140, y0: 60, y1: 180 },
			{ id: 2, x0: 0, x1: 50, y0: 0, y1: 100 }
		]
	};
	await page.goto('/');
	await importText(page, JSON.stringify(file));
	const height = async (placedOnly: boolean, x: number, y: number) => {
		await view(page, 'Tape').check();
		await onlyPlaced(page).setChecked(placedOnly);
		await hoverMap(page, x, y);
		return Number(/predicted ([+-]?[\d.]+)/.exec(await readout(page))![1]);
	};
	// The middle point was measured at 0.2; the mean of the nine heights, 0.4 / 9, is taken off.
	await view(page, 'Measured now').check();
	await hoverMap(page, 117.5, 117.5);
	await expect(page.locator('#readout')).toContainText('height +0.156');

	await page.locator('#bSelStart').click();
	await page.locator('#bSelPlaced').click();
	await page.keyboard.press('Escape');
	await view(page, 'Measured now').check();
	await hoverMap(page, 117.5, 117.5);
	await expect(page.locator('#readout')).toContainText('height +0.156');
	// Tape raises the bed where it is.
	expect(await height(true, 117.5, 117.5)).toBeGreaterThan(0.156);
	const without = await height(true, 25, 40);
	expect(await height(false, 25, 40)).toBeGreaterThan(without);

	await page.getByRole('radio', { name: '3D', exact: true }).check();
	const bed = page.locator('.bed3d');
	await expect(bed).toContainText('already includes them (estimated until you measure again)');
	await onlyPlaced(page).check();
	await expect(page.locator('#bed3d')).toHaveAttribute('data-levels', '✓1:0');
	await view(page, 'Measured now').check();
	await expect(page.locator('#bed3d')).toHaveAttribute('data-levels', '');
	await expect(bed).not.toContainText('Placed strips');
});

test('a very large bed is drawn in 3D with a bounded surface', async ({ page }) => {
	const points = [3, 750, 1497];
	const [grid] = JSON.parse(OVERLAPPING).grids;
	const file = {
		...JSON.parse(OVERLAPPING),
		settings: { BW: 1500, BD: 1500, geomSet: true },
		grids: [{ ...grid, pts: points.flatMap((y) => points.map((x) => [x, y])), x1: 1497, y1: 1497 }],
		placed: [],
		planned: [{ id: 1, x0: 40, x1: 140, y0: 60, y1: 108 }],
		planStats: null
	};
	await page.goto('/');
	await importText(page, JSON.stringify(file));
	await page.getByRole('radio', { name: '3D', exact: true }).check();
	await expect(page.locator('#bed3d')).toHaveAttribute('data-ready');
	const vertices = Number(await page.locator('#bed3d').getAttribute('data-surface'));
	expect(vertices).toBeGreaterThan(9);
	// At most about a hundred triangles along each side, not one every 6 mm.
	expect(vertices).toBeLessThanOrEqual(101 * 101);
});

test('closing the page while it plans loses nothing: it plans when opened again', async ({
	page
}) => {
	const release = await holdPlanning(page);
	await page.goto('/');
	await readMesh(page);
	await expect(busy(page)).toBeVisible();
	await page.reload();
	release();
	await expect(rows(page)).toHaveCount(1);
	await expect(page.locator('#tapeLength')).toBeVisible();
	await expect(view(page, 'Tape')).toBeChecked();
});

test('without a working worker it says so and plans on the page', async ({ page }) => {
	await page.context().route(/plan-worker/, (route) => route.fulfill({ status: 404 }));
	await page.goto('/');
	await readMesh(page);
	await expect(page.locator('#tapeLength')).toBeVisible();
	await expect(page.locator('#log')).toContainText('Planning on the page instead');
});

test('when planning fails it says why and offers to try again', async ({ page }) => {
	await page.context().route(/plan-worker/, (route) => route.fulfill({ status: 404 }));
	// The page runs out of memory when it comes to planning there, which alone uses this array.
	await page.addInitScript(() => {
		const array = Int16Array;
		window.Int16Array = class {
			constructor() {
				throw new RangeError('out of memory');
			}
		} as unknown as Int16ArrayConstructor;
		Object.assign(window, { recover: () => (window.Int16Array = array) });
	});
	await page.goto('/');
	await readMesh(page);
	await expect(page.locator('#planStatus')).toContainText('Planning failed: out of memory');
	await expect(page.locator('#step2 .next')).toHaveText('Next: press “Try again” in step 2.');
	await expect(busy(page)).toBeHidden();
	await page.evaluate(() => (window as never as { recover(): void }).recover());
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(page.locator('#tapeLength')).toBeVisible();
});

test('planning never blocks the page, also on a slow processor', async ({ page }) => {
	test.slow();
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	// Large enough that planning on the page would hold it for seconds.
	const row = (j: number) =>
		Array.from({ length: 50 }, (_, i) => (0.1 * Math.sin(i / 8) * Math.cos(j / 9)).toFixed(4));
	await page
		.locator('#meshText')
		.fill(Array.from({ length: 50 }, (_, j) => row(j).join(' ')).join('\n'));
	for (const [id, value] of Object.entries({ MinX: 5, MinY: 5, MaxX: 230, MaxY: 230 }))
		await page.locator(`#mesh${id}`).fill(String(value));
	await page.getByRole('radio', { name: 'front of the bed' }).check();
	await page.locator('#meshTemp').fill('60');
	const session = await page.context().newCDPSession(page);
	await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
	const longest = await page.evaluate(
		() =>
			new Promise<number>((done) => {
				let longest = 0;
				new PerformanceObserver((list) => {
					for (const task of list.getEntries()) longest = Math.max(longest, task.duration);
				}).observe({ type: 'longtask' });
				const planned = () => {
					if (!document.querySelector('#tapeLength')) return requestAnimationFrame(planned);
					setTimeout(() => done(longest), 200);
				};
				document.querySelector<HTMLButtonElement>('#bMeshRead')!.click();
				planned();
			})
	);
	// Showing the new map takes some.
	expect(longest).toBeLessThan(600);
});

test('a slow connection and homing say what they wait for', async ({ page, printer }) => {
	await page.goto('/');
	const greet = printer.drop();
	await page.locator('#host').fill(printer.host);
	await page.locator('#bConnect').click();
	await expect(busy(page)).toHaveText('Connecting to the printer…');
	await expect(page.locator('#bConnect')).toHaveAttribute('aria-busy', 'true');
	greet();
	await expect(busy(page)).toBeHidden();
	await connectAndHome(page, printer);

	// A connection that drops is made again unasked.
	const back = printer.drop();
	await expect(busy(page)).toHaveText('Connecting to the printer…');
	back();
	await expect(busy(page)).toBeHidden();
});
