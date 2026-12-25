/**
 * @module `node scripts/run.ts icons`: regenerates the PNGs in `static/` from the favicon and the
 * social preview.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const system = '/usr/bin/chromium';
const browser = await chromium.launch({
	executablePath: existsSync(system) ? system : undefined
});

async function render(source: string, type: string, width: number, height: number, out: string) {
	const page = await browser.newPage({ viewport: { width, height } });
	const data = (await readFile(source)).toString('base64');
	// The icon's background fills the corners, because iOS rounds them itself.
	await page.setContent(
		`<body style="margin:0;background:#161b22"><img src="data:${type};base64,${data}" style="display:block;width:${width}px;height:${height}px;object-fit:cover">`
	);
	await page.screenshot({ path: out });
	await page.close();
}

try {
	await render('static/favicon.svg', 'image/svg+xml', 180, 180, 'static/apple-touch-icon.png');
	for (const size of [192, 512])
		await render('static/favicon.svg', 'image/svg+xml', size, size, `static/icon-${size}.png`);
	await render('docs/assets/social-preview.png', 'image/png', 1200, 630, 'static/og-image.png');
} finally {
	await browser.close();
}
