/**
 * @module Drives the built app through the demo story against the pretend printer. Writes the footage
 * (Chromium's screencast) and `events.json` (when and where things happened) to `demo/build/`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { chromium, type Locator } from '@playwright/test';
import { startDemo } from './app.ts';

const OUT = 'demo/build';
const VIEW = { width: 1440, height: 900 };
const system = '/usr/bin/chromium';

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

await rm(OUT, { recursive: true, force: true });
await mkdir(`${OUT}/frames`, { recursive: true });

const demo = await startDemo({ probeDelayMs: 25 });
const browser = await chromium.launch({
	executablePath: existsSync(system) ? system : undefined,
	// Twice the pixels, so that the camera can zoom in and stay sharp.
	args: ['--force-device-scale-factor=2']
});
try {
	const context = await browser.newContext({ viewport: null });
	const page = await context.newPage();
	const session = await context.newCDPSession(page);
	const { windowId } = await session.send('Browser.getWindowForTarget');
	await session.send('Emulation.setDeviceMetricsOverride', {
		...VIEW,
		deviceScaleFactor: 2,
		mobile: false
	});
	await session.send('Browser.setWindowBounds', { windowId, bounds: VIEW });
	page.on('dialog', (dialog) => void dialog.accept());
	await page.goto(demo.url);
	await page.locator('#connText').waitFor();

	const frames: { at: number; data: string }[] = [];
	session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
		frames.push({ at: metadata.timestamp!, data });
		void session.send('Page.screencastFrameAck', { sessionId });
	});
	await session.send('Page.startScreencast', { format: 'jpeg', quality: 92 });
	const start = Date.now() / 1000;
	const now = () => Date.now() / 1000 - start;
	const hold = (seconds: number) => page.waitForTimeout(seconds * 1000);

	const captions: { at: number; text: string }[] = [];
	const shots: { at: number; zoom: number; box?: Box }[] = [];
	const clicks: { at: number; x: number; y: number }[] = [];
	const say = (text: string) => captions.push({ at: now(), text });
	/** Points the camera at an element, or back at the whole window. */
	const look = async (target?: Locator, zoom = 1) =>
		shots.push({ at: now(), zoom, box: (await target?.boundingBox()) ?? undefined });
	/** Moves the drawn cursor to an element, then clicks it. */
	const click = async (target: Locator, travel = 0.6) => {
		await target.scrollIntoViewIfNeeded();
		const box = (await target.boundingBox())!;
		await hold(travel);
		clicks.push({ at: now(), x: box.x + box.width / 2, y: box.y + box.height / 2 });
		await target.click();
	};
	const measured = async (rows: number) => {
		await page
			.locator('#gridHist tbody tr')
			.nth(rows - 1)
			.waitFor();
		await page.locator('#runBar').waitFor({ state: 'hidden' });
		const cells = page.locator('#gridHist tbody tr').last().locator('td');
		return { rms: await cells.nth(3).innerText(), peak: await cells.nth(4).innerText() };
	};
	const map = page.locator('#mapBox');
	const panel = page.locator('#stripPanel');

	say('Connect to your printer');
	await look(page.locator('#connForm'), 1.7);
	await page.locator('#host').click();
	await page.locator('#host').pressSequentially(demo.host, { delay: 40 });
	await click(page.locator('#bConnect'), 0.4);
	await page.locator('#connText').getByText('connected: ready').waitFor();
	await hold(1.5);
	await look(page.locator('#step1'), 1.4);
	await click(page.getByRole('button', { name: 'Home all (G28)' }));

	say('Probe the bed with its own sensor');
	await click(page.locator('#bGrid'));
	await look();
	const before = await measured(1);
	say('A height map of the warped bed');
	await look(map, 1.6);
	await hold(2.6);

	say('The plan: which strips, and where');
	await click(page.getByRole('radio', { name: 'Predicted after planned tape' }));
	await look(map, 1.45);
	await hold(2.2);
	await click(page.getByRole('radio', { name: 'Measured now' }), 0.3);

	say('Step through the strips, one at a time');
	await click(page.locator('#bNext'));
	await look(panel, 1.6);
	await hold(1.6);
	await click(page.locator('#bNext'), 0.3);
	await hold(1.4);
	await click(page.locator('#bPrev'), 0.3);

	say('Stick each one on and mark it placed');
	await look(page.locator('#left'), 1.3);
	while (await page.locator('#bSelPlaced').isVisible()) {
		await click(page.locator('#bSelPlaced'), 0.35);
		await hold(0.25);
	}

	say('Measure again to verify');
	await page.keyboard.press('Escape');
	await look();
	await click(page.locator('#bGrid'));
	const after = await measured(2);
	const verified = now();
	say('Flatter. The tape model is now fitted to your bed');
	await look(map, 1.4);
	await hold(3.5);
	const duration = now();
	await session.send('Page.stopScreencast');

	const concat: string[] = [];
	for (const [i, frame] of frames.entries()) {
		const name = `frames/${i}.jpg`;
		await writeFile(`${OUT}/${name}`, Buffer.from(frame.data, 'base64'));
		const from = i ? Math.max(0, frame.at - start) : 0;
		const to = i + 1 < frames.length ? Math.max(0, frames[i + 1].at - start) : duration;
		concat.push(`file '${name}'`, `duration ${Math.max(0, to - from).toFixed(4)}`);
	}
	await writeFile(`${OUT}/frames.txt`, concat.join('\n') + '\n');
	execFileSync('ffmpeg', [
		...['-y', '-loglevel', 'error', '-f', 'concat', '-i', `${OUT}/frames.txt`],
		// The screencast only sends changes, so the last picture is held to the end.
		...['-vf', 'fps=30,tpad=stop_mode=clone:stop_duration=30,format=yuv420p'],
		...['-t', String(duration)],
		// A keyframe every second keeps seeking exact while rendering.
		...['-c:v', 'libx264', '-crf', '16', '-g', '30', '-movflags', '+faststart'],
		`${OUT}/footage.mp4`
	]);
	await rm(`${OUT}/frames`, { recursive: true });
	await rm(`${OUT}/frames.txt`);
	const events = { view: VIEW, duration, captions, shots, clicks, verified, before, after };
	await writeFile(`${OUT}/events.json`, JSON.stringify(events, null, '\t'));
	console.log(`footage: ${duration.toFixed(1)} s from ${frames.length} frames`);
} finally {
	await browser.close();
	await demo.close();
}
