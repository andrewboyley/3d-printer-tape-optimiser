import { connect } from './support/app.ts';
import { expect, test } from './support/test.ts';

for (const path of ['/', '/some/deep/link'])
	test(`${path} loads the app with a policy that lets it reach a printer`, async ({
		page,
		printer
	}) => {
		const response = await page.goto(path);
		expect(response!.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 2, name: /Bed map/ })).toBeVisible();
		// Built files carry the policy in the page; `vite preview` sends it as a header.
		const meta = page.locator('meta[http-equiv="content-security-policy"]');
		const policy = (await meta.count())
			? await meta.getAttribute('content')
			: response!.headers()['content-security-policy'];
		expect(policy).toMatch(/connect-src[^;]* ws: wss:/);
		await connect(page, printer);
	});
