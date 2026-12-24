/** @module Planning by itself: the page stays responsive, says what it is doing and shows the result. */
import type { Page } from '@playwright/test';
import { connectAndHome, importText, openDetails, readExample } from './support/app.ts';
import { OVERLAPPING } from './support/session.ts';
import { expect, test } from './support/test.ts';

const view = (page: Page, name: string) => page.getByRole('radio', { name });
const busy = (page: Page) => page.locator('#progress');
const rows = (page: Page) => page.locator('#gridHist tbody tr');

/** Planning waits until `release` is called: the worker does not get its request before. */
const holdPlanning = (page: Page) =>
	page.addInitScript(() => {
		const post = Worker.prototype.postMessage;
		const held: (() => void)[] = [];
		let holding = true;
		Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
			const send = () => post.apply(this, args as Parameters<typeof post>);
			if (holding) held.push(send);
			else send();
		};
		Object.assign(window, {
			release() {
				holding = false;
				for (const send of held.splice(0)) send();
			}
		});
	});
const release = (page: Page) =>
	page.evaluate(() => (window as never as { release(): void }).release());

async function readMesh(page: Page) {
	await page.locator('#bMeshExample').click();
	await page.locator('#bMeshRead').click();
}

test('the mesh is shown at once, then that it is planning, then the prediction', async ({
	page
}) => {
	await holdPlanning(page);
	await page.goto('/');
	await readMesh(page);
	await expect(rows(page)).toHaveCount(1);
	await expect(busy(page)).toHaveText('Planning the tape…');
	await expect(page.getByRole('button', { name: 'Stop after current point' })).toBeHidden();
	await expect(view(page, 'Measured now')).toBeChecked();
	await expect(page.locator('#planStatus')).toContainText('Planning…');
	await release(page);
	await expect(page.locator('#tapeLength')).toBeVisible();
	await expect(view(page, 'With all tape')).toBeChecked();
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
	await expect(view(page, 'Measured now')).toBeChecked();
	await expect(busy(page)).toBeHidden();

	await page.evaluate(() => {
		const post = Worker.prototype.postMessage;
		const held: (() => void)[] = [];
		Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
			held.push(() => post.apply(this, args as Parameters<typeof post>));
		};
		Object.assign(window, { release: () => held.splice(0).forEach((send) => send()) });
	});
	await openDetails(page.locator('#step2 details.sub:has(#s_W)'));
	await page.getByRole('radio', { name: /^Least tape/ }).check();
	await expect(busy(page)).toHaveText('Planning the tape…');
	await expect(page.locator('#stripPanel')).toContainText('Old plan');
	await page.locator('#bNext').click();
	await expect(page.locator('#bSelPlaced')).toBeDisabled();
	await view(page, 'With placed tape').check();
	await expect(view(page, 'With placed tape')).toBeChecked();

	await release(page);
	await expect(page.locator('#stripPanel')).toContainText('have changed');
	await expect(page.locator('#stripPanel')).not.toContainText('Old plan');
	await expect(view(page, 'With all tape')).toBeChecked();
});

test('the placed tape view draws the placed strips and the next, and any selected', async ({
	page
}) => {
	await page.goto('/');
	await importText(page, OVERLAPPING);
	const drawn = async () =>
		JSON.parse((await page.locator('#bed').getAttribute('data-labels'))!).strips.length;
	await expect.poll(drawn).toBe(4);
	await view(page, 'With placed tape').check();
	await expect.poll(drawn).toBe(2);
	// Stepping reaches the hidden strips too, without leaving the view.
	await page.locator('#bNext').click();
	await page.locator('#bNext').click();
	await expect.poll(drawn).toBe(3);
	await expect(view(page, 'With placed tape')).toBeChecked();
});

test('a saved session without its plan plans on load', async ({ page }) => {
	await page.goto('/');
	const file = { ...JSON.parse(OVERLAPPING), placed: [], planned: [] };
	await importText(page, JSON.stringify(file));
	await expect(page.locator('#tapeLength')).toBeVisible();
	await page.reload();
	await expect(page.locator('#tapeLength')).toBeVisible();
	await expect(view(page, 'With all tape')).toBeChecked();
});

test('without a working worker it says so and plans on the page', async ({ page }) => {
	await page.addInitScript(() => {
		Worker.prototype.postMessage = function (this: Worker) {
			setTimeout(() => this.onerror!(new Event('error') as ErrorEvent));
		};
	});
	await page.goto('/');
	await readMesh(page);
	await expect(page.locator('#tapeLength')).toBeVisible();
	await expect(page.locator('#log')).toContainText('Planning on the page instead');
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
});
