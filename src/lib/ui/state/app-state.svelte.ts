/** @module Reactive mirror of the application, and how the views run commands. */
import { currentReach } from '../../application/bed-reach.ts';
import type { Capabilities } from '../../application/capabilities.ts';
import type { AppContext } from '../../application/context.ts';
import { plannedGrid } from '../../application/measure-grid.ts';
import { printerReadiness } from '../../application/guards.ts';
import { preparation, type CommandControl } from '../../application/prepare.ts';
import { greyPlanned } from '../view-model/shown-strips.ts';
import { groupStrips } from '../view-model/strips.ts';
import { commandBlockers } from '../view-model/blockers.ts';
import { comparisonAdvice, type Comparison } from '../view-model/reports.ts';
import { recordedText } from '../view-model/klipper-mesh.ts';
import { preparationQuestion } from '../view-model/confirmations.ts';
import { planStatusOf, type PlanStatus } from '../view-model/plan-status.ts';
import { progressOf, stoppingText, type Progress } from '../view-model/steps.ts';
import type { LogBook } from './log-book.svelte.ts';

/** What became of an import, to be shown beside its button. */
export interface Outcome {
	text: string;
	failed: boolean;
}

/** What the views read. Every property is reactive. */
export class AppState {
	session = $state.raw() as AppContext['store']['state'];
	connection = $state.raw() as AppContext['printer']['connectionState'];
	status = $state.raw() as ReturnType<AppContext['printer']['status']>;
	busy = $state(false);
	blockers = $state.raw() as ReturnType<typeof commandBlockers>;
	/** What a measurement would have to do first. */
	preparation = $state.raw() as ReturnType<typeof preparation>;
	/** The four steps and what to do next. */
	tracker = $state.raw() as Progress;
	readonly capabilities: Capabilities;
	/** What the probe can reach; only replaced when it changes. */
	reach = $state.raw() as ReturnType<typeof currentReach>;
	/** How many points a grid measurement would probe. */
	gridPoints = $state(0);
	/** How to measure again so that the result can be compared. */
	comparison = $state.raw() as Comparison;
	/** The state of the plan on screen. */
	plan = $state.raw() as PlanStatus;
	groups = $derived.by(() => {
		const groups = groupStrips(this.session.placed, this.session.planned);
		return this.plan.outdated ? greyPlanned(groups) : groups;
	});
	/** Counts fresh starts, so that half-filled inputs are thrown away. */
	restarts = $state(0);
	/** Status line of a running measurement, `''` when there is none. */
	progress = $state('');
	/** Whether the planner is at work, for the run bar. */
	private planning = $state(false);
	/** Set from "Stop" until the command has ended. */
	private stopping = $state(false);
	/** What the commands in progress are doing. */
	private tasks = $state.raw<readonly string[]>([]);
	/** What the run bar says, `''` when nothing is going on. */
	activity = $derived.by(() => {
		// What the user has just asked for comes before the progress of a command.
		const asked = this.tasks.at(-1);
		if (asked) return asked;
		if (this.stopping) return stoppingText(this.progress);
		if (this.progress) return this.progress;
		if (this.connection === 'connecting') return 'Connecting to the printer…';
		if (this.planning) return 'Planning the tape…';
		return this.busy ? 'Waiting for the printer…' : '';
	});
	/** Present while a command can be stopped. */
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
		context.soak.onChange(refresh);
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
	 * {@link run} for a command that records a measurement, saying what became of it.
	 *
	 * @param command - An importing use case call.
	 * @param options - As for {@link run}.
	 * @returns What was recorded, or why nothing was.
	 */
	async record(
		command: (context: AppContext) => unknown,
		options: { doing?: string } = {}
	): Promise<Outcome> {
		let outcome: Outcome = { text: '', failed: false };
		await this.run(async (context) => {
			try {
				await command(context);
				outcome = { text: recordedText(this.session.measurements.at(-1)!), failed: false };
			} catch (error) {
				outcome = { text: (error as Error).message, failed: true };
				throw error;
			}
		}, options);
		return outcome;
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
	 * Runs a command that shows progress and can be stopped.
	 *
	 * @param measurement - A measuring or preparing use case call.
	 */
	async measure(
		measurement: (context: AppContext, control: CommandControl) => Promise<void>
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

	/**
	 * Runs a move, after asking to home first if the printer needs that.
	 *
	 * @param command - A use case that homes when told to.
	 * @param action - What the question says happens after homing.
	 * @param doing - What the run bar says while a homed printer moves.
	 */
	move(
		command: (context: AppContext, control?: CommandControl) => Promise<void>,
		action: string,
		doing: string
	): void {
		if (!this.preparation.home) return void this.run(command, { doing });
		const confirmed = { ...this.preparation, restart: false, heat: 'off' as const, level: '' };
		if (confirm(preparationQuestion(confirmed, action)))
			void this.measure((context, control) => command(context, { ...control, confirmed }));
	}

	/** Ends the running command once what the printer is doing now has finished. */
	stopMeasuring(): void {
		if (!this.stopper) return;
		this.stopper.abort();
		this.stopping = true;
		this.log.notify('will stop after the running command');
	}

	private refresh(): void {
		const { store, printer, activity } = this.context;
		this.session = store.state;
		this.connection = printer.connectionState;
		this.status = printer.status();
		this.busy = activity.isBusy;
		this.blockers = commandBlockers(this.context);
		this.preparation = preparation(this.context);
		const grid = plannedGrid(this.context).points;
		this.gridPoints = grid.length;
		const connected = this.connection === 'connected';
		const probing = connected ? { grid, klipper: !!this.status.bedMesh } : {};
		this.comparison = comparisonAdvice(this.session, probing);
		this.planning = this.context.planning.planning;
		this.plan = planStatusOf(this.session, this.context.planning);
		this.tracker = progressOf(
			this.session,
			{ ...printerReadiness(this.context), ...probing },
			this.plan
		);
		const reach = currentReach(this.context);
		if (JSON.stringify(reach) !== JSON.stringify(this.reach)) this.reach = reach;
	}
}
