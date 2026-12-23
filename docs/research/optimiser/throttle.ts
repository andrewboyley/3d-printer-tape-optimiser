/**
 * Planning time in Chromium with the CPU slowed, for planner.ts and, if present, planner.old.ts (see
 * same.ts). `node docs/research/optimiser/run.ts throttle`
 */
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { build, type Rolldown } from 'vite';
import type { planStrips } from '../../../src/lib/domain/planner.ts';
import { CASES, loadCase, OPTIONS } from './problem.ts';

const jobs = [0, 5].flatMap((pieceCost) =>
	CASES.map((name) => {
		const { grid, heights } = loadCase(name);
		const options = { ...OPTIONS, freedom: 'offset-and-tilt' as const, pieceCost };
		return { points: grid.points, heights, options };
	})
);

const executablePath = existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined;
const browser = await chromium.launch({ executablePath });
for (const file of ['planner.old.ts', 'planner.ts']) {
	const entry = `src/lib/domain/${file}`;
	if (!existsSync(entry)) continue;
	const output = (await build({
		configFile: false,
		logLevel: 'silent',
		build: { write: false, lib: { entry, formats: ['iife'], name: 'planner' } }
	})) as Rolldown.RolldownOutput[];
	for (const rate of [1, 4, 6]) {
		const page = await browser.newPage();
		await page.addScriptTag({ content: output[0].output[0].code });
		const session = await page.context().newCDPSession(page);
		await session.send('Emulation.setCPUThrottlingRate', { rate });
		const times = await page.evaluate((all) => {
			const { planner } = window as unknown as { planner: { planStrips: typeof planStrips } };
			return all.map(({ points, heights, options }) => {
				const start = performance.now();
				planner.planStrips(points, heights, [], options);
				return performance.now() - start;
			});
		}, jobs);
		times.sort((a, b) => a - b);
		console.log(
			`${file}, CPU ${rate}x slower: median ${times[times.length >> 1].toFixed(0)} ms, worst ${times.at(-1)!.toFixed(0)} ms`
		);
		await page.close();
	}
}
await browser.close();
