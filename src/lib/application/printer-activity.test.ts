import { expect, it } from 'vitest';
import { PrinterActivity } from './printer-activity.ts';

it('tells listeners when a task starts and ends, also a failing one', async () => {
	const activity = new PrinterActivity();
	const seen: boolean[] = [];
	activity.onChange(() => seen.push(activity.isBusy));
	await expect(activity.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
	expect(seen).toEqual([true, false]);
});
