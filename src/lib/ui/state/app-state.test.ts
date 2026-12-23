import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHarness } from '../../application/testing/harness.ts';
import { AppState } from './app-state.svelte.ts';
import { LogBook } from './log-book.svelte.ts';

describe('AppState.run', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('logs a failure, and alerts unless told not to', async () => {
		const alert = vi.fn();
		vi.stubGlobal('alert', alert);
		const log = new LogBook();
		const notify = vi.spyOn(log, 'notify');
		const app = new AppState(createHarness().context, log);
		const fail = () => {
			throw new Error('boom');
		};

		await app.run(fail, { alert: false });
		expect(notify).toHaveBeenLastCalledWith('ERROR: boom');
		expect(alert).not.toHaveBeenCalled();

		await app.run(fail);
		expect(alert).toHaveBeenCalledWith('boom');
	});
});
