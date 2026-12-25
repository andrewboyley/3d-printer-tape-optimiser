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

test('the manifest is served as one, with icons of the sizes it names', async ({ request }) => {
	const response = await request.get('/site.webmanifest');
	expect(response.headers()['content-type']).toContain('application/manifest+json');
	const { icons } = JSON.parse(await response.text()) as {
		icons: { src: string; sizes: string; type: string }[];
	};
	const pngs = icons.filter((icon) => icon.type === 'image/png');
	expect(pngs.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
	for (const { src, sizes } of pngs) {
		const png = await (await request.get(src)).body();
		// Width and height in the PNG header.
		expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes);
	}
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
