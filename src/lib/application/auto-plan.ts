/** @module Plans whenever the session's plan is missing or out of date, off the page's thread. */
import {
	applyPlan,
	planDue,
	planRequest,
	replan,
	stripsReturned,
	type PlanRequest
} from '../domain/session/fitting.ts';
import { rectKey } from '../domain/session/numbering.ts';
import type { SessionState } from '../domain/session/state.ts';
import type { NoticePort } from './ports/notice-port.ts';
import type { PlannerPort } from './ports/planner-port.ts';
import type { PrinterActivity } from './printer-activity.ts';
import type { SessionStore } from './session-store.ts';

/** How long the page gets to paint before planning on it. */
const PAINT_DELAY_MS = 30;

interface Dependencies {
	store: SessionStore;
	activity: PrinterActivity;
	planner: PlannerPort;
	notices: NoticePort;
}

const strips = ({ planned }: SessionState): string => planned.map(rectKey).sort().join(';');

/**
 * Watches the session. A result for a session that has changed meanwhile is dropped and planned
 * again, so placed strips and newer settings are never overwritten. Nothing is applied while a
 * printer command runs, which may be working on the current plan.
 */
export class AutoPlanner {
	/** Whether a plan is being worked out. */
	planning = false;
	/** Why the last attempt failed, `''` if it did not. */
	failure = '';
	/** The latest plan that replaced strips still to be stuck on, after some had been. */
	private changed: { residual: readonly number[]; placed: number } | null = null;
	/** The request that failed, which is not tried again unasked. */
	private failed = '';
	private current: Promise<void> = Promise.resolve();
	private readonly listeners = new Set<() => void>();

	/** @param context - Dependencies. Plans at once if the restored session needs it. */
	constructor(private readonly context: Dependencies) {
		context.store.subscribe(() => this.check());
		context.activity.onChange(() => this.check());
		this.check();
	}

	/** Whether the plan shown replaced strips the user may have cut, and no more tape has gone on. */
	get stripsChanged(): boolean {
		const { planSummary, placed } = this.context.store.state;
		return (
			!!this.changed &&
			this.changed.residual === planSummary?.residual &&
			this.changed.placed === placed.length
		);
	}

	/**
	 * @param listener - Called when {@link planning} or {@link failure} changes.
	 * @returns Stops the calls.
	 */
	onChange(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** @returns Resolves once nothing is being planned. */
	settled(): Promise<void> {
		return this.current;
	}

	/** Tries again what failed. */
	retry(): void {
		this.failed = this.failure = '';
		this.announce();
		this.check();
	}

	private check(): void {
		if (this.planning) return;
		if (this.failure && !planDue(this.context.store.state)) {
			this.failed = this.failure = '';
			this.announce();
		}
		if (this.next()) this.current = this.run();
	}

	/** What to plan now, if anything. */
	private next(): { request: PlanRequest; key: string } | null {
		const { store, activity } = this.context;
		if (activity.isBusy || !planDue(store.state)) return null;
		const request = planRequest(store.state)!;
		const key = JSON.stringify(request);
		return key === this.failed ? null : { request, key };
	}

	private async run(): Promise<void> {
		this.planning = true;
		this.failure = '';
		this.announce();
		for (let job = this.next(); job; job = this.next()) await this.attempt(job);
		this.planning = false;
		this.announce();
	}

	private async attempt({ request, key }: { request: PlanRequest; key: string }): Promise<void> {
		const { store, planner, notices } = this.context;
		const unchanged = () => this.next()?.key === key;
		try {
			let next: SessionState;
			try {
				const plan = await planner.plan(request);
				if (!unchanged()) return;
				next = applyPlan(store.state, plan);
			} catch (error) {
				notices.notify(
					`Planning in the background failed (${(error as Error).message}). Planning on the page instead, which may freeze for a moment.`
				);
				await new Promise((resolve) => setTimeout(resolve, PAINT_DELAY_MS));
				if (!unchanged()) return;
				next = replan(store.state);
			}
			this.take(next);
		} catch (error) {
			this.failed = key;
			this.failure = (error as Error).message;
			notices.notify(`ERROR: planning failed: ${this.failure}`);
		}
	}

	private take(next: SessionState): void {
		const before = this.context.store.state;
		const onBed = before.placed.length > 0 || stripsReturned(before);
		const replaced = onBed && !!before.planSummary && strips(before) !== strips(next);
		this.changed = replaced
			? { residual: next.planSummary!.residual, placed: next.placed.length }
			: null;
		if (replaced)
			this.context.notices.notify(
				'the strips still to place have changed: check any you have already cut'
			);
		this.context.store.replace(next);
	}

	private announce(): void {
		for (const listener of this.listeners) listener();
	}
}
