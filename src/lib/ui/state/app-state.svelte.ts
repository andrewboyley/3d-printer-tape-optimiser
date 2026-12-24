/** @module Reactive mirror of the application, and how the views run commands. */
import { currentReach } from '../../application/bed-reach.ts';
import type { ChangedStrips } from '../../application/auto-plan.ts';
import type { Capabilities } from '../../application/capabilities.ts';
import type { AppContext } from '../../application/context.ts';
import { plannedGrid } from '../../application/measure-grid.ts';
import { printerReadiness } from '../../application/guards.ts';
import type { MeasurementControl } from '../../application/probe-points.ts';
import { planDue } from '../../domain/session/fitting.ts';
import { greyPlanned } from '../view-model/shown-strips.ts';
import { groupStrips } from '../view-model/strips.ts';
import { commandBlockers } from '../view-model/blockers.ts';
import { progressOf, type Progress } from '../view-model/steps.ts';
import type { LogBook } from './log-book.svelte.ts';

/** What the views read. Every property is reactive. */
export class AppState {
	session = $state.raw() as AppContext['store']['state'];
	connection = $state.raw() as AppContext['printer']['connectionState'];
	status = $state.raw() as ReturnType<AppContext['printer']['status']>;
	busy = $state(false);
	blockers = $state.raw() as ReturnType<typeof commandBlockers>;
	/** The five steps and what to do next. */
	tracker = $state.raw() as Progress;
	readonly capabilities: Capabilities;
	/** What the probe can reach; only replaced when it changes. */
	reach = $state.raw() as ReturnType<typeof currentReach>;
	/** How many points a grid measurement would probe. */
	gridPoints = $state(0);
	/** Set while the planned strips shown are those of a plan that is about to be replaced. */
	outdated = $derived(this.session?.planned.length > 0 && planDue(this.session));
	groups = $derived.by(() => {
		const groups = groupStrips(this.session.placed, this.session.planned);
		return this.outdated ? greyPlanned(groups) : groups;
	});
	/** Counts fresh starts, so that half-filled inputs are thrown away. */
	restarts = $state(0);
	/** Status line of a running measurement, `''` when there is none. */
	progress = $state('');
	/** Whether a plan is being worked out. */
	planning = $state(false);
	/** Set from "Stop" until the measurement has ended. */
	private stopping = $state(false);
	/** Why planning failed, `''` if it did not. */
	planFailure = $state('');
	private changed = $state.raw<ChangedStrips | null>(null);
	/** Set while the plan on screen replaced strips the user may have cut, until more tape goes on. */
	stripsChanged = $derived(
		!!this.changed &&
			this.changed.residual === this.session.planSummary?.residual &&
			this.changed.placed === this.session.placed.length
	);
	/** What the commands in progress are doing. */
	private tasks = $state.raw<readonly string[]>([]);
	/** What the run bar says, `''` when nothing is going on. */
	activity = $derived(
		// What the user has just asked for comes before the progress of a measurement.
		this.tasks.at(-1) ||
			(this.stopping ? 'Stopping after the current point…' : this.progress) ||
			(this.connection === 'connecting'
				? 'Connecting to the printer…'
				: this.planning
					? 'Planning the tape…'
					: this.busy
						? 'Waiting for the printer…'
						: '')
	);
	/** Present while a measurement can be stopped. */
	private stopper = $state.raw<AbortController | null>(null);

	/**
	 * @param context - The application.
	 * @param log - Where notices go.
	 */
	constructor(
		private readonly context: AppContext,
		readonly log: LogBook
	) {
		this.capabilities = context.capabilities;
		this.refresh();
		const refresh = () => this.refresh();
		context.store.subscribe(refresh);
		context.printer.onStatusChange(refresh);
		context.activity.onChange(refresh);
		context.planning.onChange(refresh);
	}

	get measuring(): boolean {
		return this.stopper !== null;
	}

	/**
	 * Runs a command; if it fails, logs why and tells the user.
	 *
	 * @param command - A use case call.
	 * @param options - `alert: false` only logs, for failures that need no dialog. `doing` is what
	 * the run bar says while a command that has to wait runs.
	 */
	async run(
		command: (context: AppContext) => unknown,
		options: { alert?: boolean; doing?: string } = {}
	): Promise<void> {
		const { doing } = options;
		if (doing) this.tasks = [...this.tasks, doing];
		try {
			await command(this.context);
		} catch (error) {
			const { message } = error as Error;
			this.log.notify(`ERROR: ${message}`);
			if (options.alert ?? true) alert(message);
		} finally {
			if (doing) this.tasks = this.tasks.toSpliced(this.tasks.lastIndexOf(doing), 1);
		}
	}

	/**
	 * Runs a use case at once, for a caller that needs its result or handles its error itself.
	 *
	 * @param command - A use case call.
	 * @returns What the command returns.
	 */
	call<T>(command: (context: AppContext) => T): T {
		return command(this.context);
	}

	/** @param listener - Called after every session change, once {@link session} shows it. */
	onSessionChange(listener: () => void): void {
		this.context.store.subscribe(listener);
	}

	/**
	 * Runs a measurement that shows progress and can be stopped.
	 *
	 * @param measurement - A measuring use case call.
	 */
	async measure(
		measurement: (context: AppContext, control: MeasurementControl) => Promise<void>
	): Promise<void> {
		const stopper = new AbortController();
		await this.run(async (context) => {
			this.stopper = stopper;
			this.log.open = true;
			try {
				await measurement(context, {
					signal: stopper.signal,
					onProgress: (message) => (this.progress = message)
				});
			} finally {
				this.stopper = null;
				this.stopping = false;
			}
		});
	}

	/** Ends the running measurement after the current point. */
	stopMeasuring(): void {
		this.stopper?.abort();
		this.stopping = true;
		this.log.notify('will stop after the current point');
	}

	/** Plans again after a failure. */
	retryPlanning(): void {
		this.context.planning.retry();
	}

	private refresh(): void {
		const { store, printer, activity } = this.context;
		this.session = store.state;
		this.connection = printer.connectionState;
		this.status = printer.status();
		this.busy = activity.isBusy;
		this.blockers = commandBlockers(this.context);
		this.gridPoints = plannedGrid(this.context).points.length;
		this.tracker = progressOf(this.session, printerReadiness(this.context));
		const reach = currentReach(this.context);
		if (JSON.stringify(reach) !== JSON.stringify(this.reach)) this.reach = reach;
		const { planning, failure, changed } = this.context.planning;
		this.planning = planning;
		this.planFailure = failure;
		this.changed = changed;
	}
}
