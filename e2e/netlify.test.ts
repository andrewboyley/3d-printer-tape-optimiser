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

for (const path of ['/', '/?from=a-link'])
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

for (const path of ['/does-not-exist', '/llms.txt', '/.well-known/security.txt'])
	test(`${path} is a 404 that links to the planner`, async ({ request }) => {
		const response = await request.get(site.url + path);
		expect(response.status()).toBe(404);
		for (const [name, value] of Object.entries(site.headers))
			expect(response.headers()[name.toLowerCase()]).toBe(value);
		expect(await response.text()).toContain('<a href="/">');
	});

test('the 404 page allows the same Netlify badge script as the app', async ({ request }) => {
	const badge = async (path: string) =>
		/'sha256-BkK[^']+'/.exec(await (await request.get(site.url + path)).text())?.[0];
	expect(await badge('/404.html')).toBeDefined();
	expect(await badge('/404.html')).toBe(await badge('/'));
});

test('the manifest has its own content type', async ({ request }) => {
	const response = await request.get(`${site.url}/site.webmanifest`);
	expect(response.headers()['content-type']).toBe('application/manifest+json');
});
