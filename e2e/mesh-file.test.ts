import { hoverMap } from './support/app.ts';
import { expect, test } from './support/test.ts';

for (const file of ['printer.cfg', 'bed_mesh.json'])
	test(`a mesh uploaded from ${file} needs no printer`, async ({ page, printer }) => {
		await page.goto('/');
		await page.locator('#fMeshFile').setInputFiles(`e2e/fixtures/${file}`);
		await expect(page.locator('#gridHist tbody tr')).toHaveCount(1);
		await expect(page.locator('#log')).toContainText('imported Klipper mesh "default": 3×3 points');
		await expect(page.locator('#steps li.current')).not.toContainText('Measure');
		await expect(page.locator('#steps li').first()).toContainText('✓');
		await hoverMap(page, 120, 120);
		await expect(page.locator('#readout')).toContainText(/height [+-]?\d/);
		expect(printer.calls).toEqual([]);
	});

test('a file without a mesh is reported', async ({ page, dialogs }) => {
	await page.goto('/');
	await page.locator('#fMeshFile').setInputFiles({
		name: 'notes.txt',
		mimeType: 'text/plain',
		buffer: Buffer.from('hello')
	});
	await expect(page.locator('#log')).toContainText('ERROR: No bed mesh found');
	expect(dialogs).toHaveLength(1);
	await expect(page.locator('#gridHist tbody tr')).toHaveCount(0);
});
