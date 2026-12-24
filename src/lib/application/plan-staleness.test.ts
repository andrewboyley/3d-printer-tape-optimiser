import { describe, expect, it, vi } from 'vitest';
import { planDue, planStale } from '../domain/session/fitting.ts';
import type { Plan } from '../domain/planner.ts';
import { createAppContext } from './context.ts';
import { measureGrid } from './measure-grid.ts';
import { correctStripPosition, placeStrip, unplaceAllStrips, unplaceStrip } from './pieces.ts';
import type { PlannerPort } from './ports/planner-port.ts';
import { importSession, exportSession, startOver, updateSettings } from './session-files.ts';
import { createHarness } from './testing/harness.ts';
import { inlinePlanner } from '../infrastructure/inline-planner.ts';
import { MemoryStorage } from '../infrastructure/memory-storage.ts';

/** Makes planning on the page fail. */
const failing = vi.hoisted(() => ({ planStrips: false }));
vi.mock('../domain/planner.ts', async (original) => {
	const planner = await original<typeof import('../domain/planner.ts')>();
	return {
		...planner,
		planStrips: (...args: Parameters<typeof planner.planStrips>) => {
			if (failing.planStrips) throw new Error('out of memory');
			return planner.planStrips(...args);
		}
	};
});

async function measured() {
	const harness = createHarness();
	await measureGrid(harness.context);
	await harness.context.planning.settled();
	return harness;
}

type Context = ReturnType<typeof createHarness>['context'];
const first = (context: Context) => context.store.state.planned[0];
const settle = (context: Context) => context.planning.settled();

/** A measured session whose next plan waits until it is released. */
async function held() {
	const { context, storage, printer, clock } = await measured();
	const waiting: { resolve: () => void; reject: (error: Error) => void }[] = [];
	const planner: PlannerPort = {
		plan: (request) =>
			new Promise<Plan>((resolve, reject) =>
				waiting.push({ resolve: () => void inlinePlanner.plan(request).then(resolve), reject })
			)
	};
	const log: string[] = [];
	const slow = createAppContext({
		printer,
		storage,
		clock,
		planner,
		capabilities: context.capabilities,
		notices: { notify: (message) => log.push(message) }
	});
	const release = async () => {
		while (slow.planning.planning) {
			waiting.shift()?.resolve();
			await new Promise((resolve) => setTimeout(resolve));
		}
	};
	return { context: slow, storage, waiting, release, log };
}

describe('planning by itself', () => {
	it('plans after measuring, and not again when strips are placed or unmarked', async () => {
		const { context } = await measured();
		const { planned, planSummary } = context.store.state;
		expect(planned.length).toBeGreaterThan(1);
		placeStrip(context, planned[0].id);
		placeStrip(context, planned[1].id);
		expect(context.planning.planning).toBe(false);
		unplaceStrip(context, planned[1].id);
		unplaceAllStrips(context);
		expect(context.planning.planning).toBe(false);
		expect(context.store.state.planned).toEqual(planned);
		expect(context.store.state.planSummary).toBe(planSummary);
	});

	it('plans again when a setting it uses changes, with tape placed too', async () => {
		const { context, log } = await measured();
		placeStrip(context, first(context).id);
		const { placed } = context.store.state;
		updateSettings(context, { originX: 2 });
		expect(context.planning.planning).toBe(false);
		updateSettings(context, { tapeCost: 100 });
		expect(context.planning.planning).toBe(true);
		await settle(context);
		expect(planDue(context.store.state)).toBe(false);
		expect(context.store.state.placed).toEqual(placed);
		expect(context.store.state.planned[0].number).toBe(2);
		expect(context.planning.changed).not.toBeNull();
		expect(log.join()).toContain('check any you have already cut');
	});

	it.each([{ pieceCost: 5 }, { allowHalfWidth: false }])(
		'plans again with %o and tape placed, also on a plan saved before the setting existed',
		async (patch) => {
			const { context } = await measured();
			placeStrip(context, first(context).id);
			const { planSummary } = context.store.state;
			const inputs = { ...planSummary!.inputs };
			delete inputs.pieceCost;
			delete inputs.allowHalfWidth;
			context.store.replace({
				...context.store.state,
				planSummary: { ...planSummary!, inputs }
			});
			updateSettings(context, patch);
			expect(context.planning.planning).toBe(true);
			await settle(context);
			expect(context.store.state.planSummary!.inputs).toMatchObject(patch);
		}
	);

	it('says nothing about changed strips while none is on the bed', async () => {
		const { context } = await measured();
		updateSettings(context, { maxLayers: 1 });
		await settle(context);
		expect(planStale(context.store.state)).toBe(false);
		expect(context.planning.changed).toBeNull();
	});

	it('plans again after the position of a placed strip is corrected', async () => {
		const { context } = await measured();
		placeStrip(context, first(context).id);
		const piece = context.store.state.placed[0];
		const { residual } = context.store.state.planSummary!;
		correctStripPosition(context, piece.id, 'x1', piece.x1 - 5);
		expect(context.planning.planning).toBe(true);
		await settle(context);
		expect(context.store.state.placed[0].x1).toBe(piece.x1 - 5);
		expect(context.store.state.planSummary!.residual).not.toEqual(residual);
	});

	it.each([
		['Undo or Peeled off', (context: Context, id: number) => unplaceStrip(context, id)],
		['Unmark all', (context: Context) => unplaceAllStrips(context)]
	])('plans again after %s of a strip the plan counted as stuck on', async (_, takeBack) => {
		const { context } = await measured();
		const { id } = first(context);
		placeStrip(context, id);
		updateSettings(context, { tapeCost: 100 });
		await settle(context);
		takeBack(context, id);
		expect(context.planning.planning).toBe(true);
		await settle(context);
		expect(context.store.state.placed).toEqual([]);
		expect(context.store.state.planSummary!.stuck).toEqual([]);
		expect(context.planning.changed).not.toBeNull();
	});

	it('plans a saved session without its plan on load, and one with a stale one', async () => {
		const { context, storage } = await measured();
		const without = { ...JSON.parse(storage.read()!), planned: [], planStats: null };
		const saved = new MemoryStorage();
		saved.write(JSON.stringify(without));
		const reopened = createHarness(saved).context;
		await settle(reopened);
		expect(reopened.store.state.planned.length).toBeGreaterThan(1);

		const stale = JSON.parse(exportSession(context));
		stale.settings.maxLayers = 1;
		importSession(context, JSON.stringify(stale));
		await settle(context);
		expect(planStale(context.store.state)).toBe(false);
	});

	it('keeps the strips of a file that has no figures about them', async () => {
		const { context } = await measured();
		const file = JSON.parse(exportSession(context));
		file.planStats = null;
		file.planned = file.planned.slice(0, 2);
		importSession(context, JSON.stringify(file));
		await settle(context);
		expect(context.store.state.planned).toHaveLength(2);
		expect(context.store.state.planSummary!.after.rms).toBeGreaterThan(0);
	});

	it('drops a result for a session that has changed, and plans that one', async () => {
		const { context, waiting, release } = await held();
		updateSettings(context, { tapeCost: 100 });
		const { id } = first(context);
		placeStrip(context, id);
		updateSettings(context, { maxLayers: 1 });
		expect(waiting).toHaveLength(1);
		await release();
		const { placed, planSummary, settings } = context.store.state;
		expect(placed.map((piece) => piece.id)).toEqual([id]);
		expect(settings.maxLayers).toBe(1);
		expect(planSummary!.inputs).toMatchObject({ maxLayers: 1, tapeCost: 100 });
		expect(planSummary!.stuck).toEqual([id]);
	});

	it('applies nothing to a session that was started over meanwhile', async () => {
		const { context, release } = await held();
		updateSettings(context, { tapeCost: 100 });
		startOver(context);
		await release();
		expect(context.store.state.measurements).toEqual([]);
		expect(context.store.state.planned).toEqual([]);
	});

	it('applies nothing while the printer is at work', async () => {
		const { context, waiting } = await held();
		updateSettings(context, { tapeCost: 100 });
		const { planned } = context.store.state;
		let finish = () => {};
		const command = context.activity.run(() => new Promise<void>((resolve) => (finish = resolve)));
		waiting.shift()!.resolve();
		await settle(context);
		expect(context.store.state.planned).toBe(planned);
		finish();
		await command;
		expect(context.planning.planning).toBe(true);
	});

	it('plans on the page when the background planner fails', async () => {
		const { context, waiting, log } = await held();
		updateSettings(context, { tapeCost: 100 });
		waiting.shift()!.reject(new Error('no worker'));
		await settle(context);
		expect(planDue(context.store.state)).toBe(false);
		expect(context.planning.failure).toBe('');
		expect(log.join()).toContain('Planning on the page instead');
	});

	it('says why planning failed and tries again only when asked', async () => {
		const { context, waiting } = await held();
		failing.planStrips = true;
		updateSettings(context, { tapeCost: 100 });
		waiting.shift()!.reject(new Error('no worker'));
		await settle(context);
		failing.planStrips = false;
		expect(context.planning.failure).toBe('out of memory');
		expect(context.planning.planning).toBe(false);
		context.store.replace({ ...context.store.state });
		expect(waiting).toHaveLength(0);
		context.planning.retry();
		expect(context.planning.failure).toBe('');
		expect(waiting).toHaveLength(1);
	});
});
