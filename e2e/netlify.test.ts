import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { publish, serveLikeNetlify } from './support/netlify-server.ts';
import { expect, test } from './support/test.ts';

test.skip(
	!existsSync(join(publish, 'index.html')),
	`${publish}/index.html is missing: run \`pnpm build:hosted\` first`
);

let site: Awaited<ReturnType<typeof serveLikeNetlify>>;

test.beforeAll(async () => {
	site = await serveLikeNetlify();
});

test.afterAll(() => site.close());

for (const path of ['/help', '/help/'])
	test(`${path} serves the help page, not the app`, async ({ page }) => {
		const response = await page.goto(site.url + path);
		expect(await response!.text()).toContain('How the bed tape planner works</h1>');
		await expect(page.locator('.katex').first()).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: /Bed map/ })).toHaveCount(0);
	});

for (const path of ['/', '/some/deep/link'])
	test(`${path} loads the app with the headers and policy of the deployment`, async ({ page }) => {
		const response = await page.goto(site.url + path);
		expect(response!.status()).toBe(200);
		expect(site.headers['X-Frame-Options']).toBe('DENY');
		for (const [name, value] of Object.entries(site.headers))
			expect(response!.headers()[name.toLowerCase()]).toBe(value);
		await expect(page.getByRole('heading', { level: 2, name: /Bed map/ })).toBeVisible();
		const policy = await page
			.locator('meta[http-equiv="content-security-policy"]')
			.getAttribute('content');
		expect(policy).toMatch(/connect-src [^;]*'self'/);
		expect(policy).not.toMatch(/connect-src[^;]* wss?:/);
	});
