import { connect } from './support/app.ts';
import { expect, test } from './support/test.ts';

for (const path of ['/', '/?from=a-link'])
	test(`${path} loads the app with a policy that lets it reach a printer`, async ({
		page,
		printer
	}) => {
		const response = await page.goto(path);
		expect(response!.status()).toBe(200);
		// Only the container's server sets these, not `vite preview`.
		if (process.env.BASE_URL)
			expect(response!.headers()).toMatchObject({
				'content-security-policy': "frame-ancestors 'none'",
				'x-frame-options': 'DENY',
				'x-content-type-options': 'nosniff',
				'referrer-policy': 'no-referrer',
				'permissions-policy': 'camera=(), microphone=(), geolocation=()'
			});
		await expect(page.getByRole('heading', { level: 2, name: /Bed map/ })).toBeVisible();
		// Built files carry the policy in the page; `vite preview` sends it as a header.
		const meta = page.locator('meta[http-equiv="content-security-policy"]');
		const policy = (await meta.count())
			? await meta.getAttribute('content')
			: response!.headers()['content-security-policy'];
		expect(policy).toMatch(/connect-src[^;]* ws: wss:/);
		await connect(page, printer);
	});

test('the container has no page for an unknown path', async ({ request }) => {
	// `vite preview` renders the app for any path.
	test.skip(!process.env.BASE_URL, 'only the container');
	for (const path of ['/does-not-exist', '/llms.txt', '/.well-known/security.txt']) {
		const response = await request.get(path);
		expect(response.status(), path).toBe(404);
		expect(response.headers()['x-frame-options']).toBe('DENY');
		expect(await response.text()).toContain('<a href="/">');
	}
});
