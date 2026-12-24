import { afterEach, describe, expect, it, vi } from 'vitest';
import { measureGrid } from '../../application/measure-grid.ts';
import { createHarness } from '../../application/testing/harness.ts';
import { AppState } from './app-state.svelte.ts';
import { LogBook } from './log-book.svelte.ts';
import { MapState } from './map-state.svelte.ts';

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

describe('the map view', () => {
	it('shows a strip that was selected already when it is picked from "Measured now"', async () => {
		const { context } = createHarness();
		await measureGrid(context);
		await context.planning.settled();
		const app = new AppState(context, new LogBook());
		const map = new MapState(app);
		const { key } = app.groups.planned[0];
		map.select(key);
		map.tape = false;

		map.toggle(key);
		expect(map.selected?.key).toBe(key);
		expect(map.tape).toBe(true);

		map.toggle(key);
		expect(map.selected).toBeUndefined();
	});

	it('goes back to "Measured now" when the bed is cleared', () => {
		const map = new MapState(new AppState(createHarness().context, new LogBook()));
		map.tape = true;
		map.onlyPlaced = true;
		map.clear();
		expect(map.mode).toBe('measured');
		expect(map.onlyPlaced).toBe(false);
	});
});
