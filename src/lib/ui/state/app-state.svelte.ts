/** @module Reactive mirror of the application, and how the views run commands. */
import { currentReach } from '../../application/bed-reach.ts';
import type { Capabilities } from '../../application/capabilities.ts';
import type { AppContext } from '../../application/context.ts';
import { plannedGrid } from '../../application/measure-grid.ts';
import { printerReadiness } from '../../application/guards.ts';
import { planTape } from '../../application/pieces.ts';
import { preparation, type CommandControl } from '../../application/prepare.ts';
import { replanDue } from '../../domain/session/fitting.ts';
import { groupStrips } from '../view-model/strips.ts';
import { commandBlockers } from '../view-model/blockers.ts';
import { recordedText } from '../view-model/klipper-mesh.ts';
import { preparationQuestion } from '../view-model/confirmations.ts';
import { progressOf, type Progress } from '../view-model/steps.ts';
import type { LogBook } from './log-book.svelte.ts';

const PAINT_DELAY_MS = 20;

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
	/** The five steps and what to do next. */
	tracker = $state.raw() as Progress;
	readonly capabilities: Capabilities;
	/** What the probe can reach; only replaced when it changes. */
	reach = $state.raw() as ReturnType<typeof currentReach>;
	/** How many points a grid measurement would probe. */
	gridPoints = $state(0);
	groups = $derived.by(() => groupStrips(this.session.placed, this.session.planned));
	/** Counts fresh starts, so that half-filled inputs are thrown away. */
	restarts = $state(0);
	/** Status line of a running command, `''` when idle. */
	progress = $state('');
	/** Stop was pressed and the running command has not ended yet. */
	stopping = $state(false);
	/** Present while a command can be stopped. */
	private stopper = $state.raw<AbortController | null>(null);

	private planQueued = false;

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
	}

	get measuring(): boolean {
		return this.stopper !== null;
	}

	/**
	 * Runs a command; if it fails, logs why and tells the user.
	 *
	 * @param command - A use case call.
	 * @param options - `alert: false` only logs, for failures that need no dialog.
	 */
	async run(
		command: (context: AppContext) => unknown,
		options: { alert?: boolean } = {}
	): Promise<void> {
		try {
			await command(this.context);
		} catch (error) {
			const { message } = error as Error;
			this.log.notify(`ERROR: ${message}`);
			if (options.alert ?? true) alert(message);
		}
	}

	/**
	 * {@link run} for a command that records a measurement, saying what became of it.
	 *
	 * @param command - An importing use case call.
	 * @returns What was recorded, or why nothing was.
	 */
	async record(command: (context: AppContext) => unknown): Promise<Outcome> {
		let outcome: Outcome = { text: '', failed: false };
		await this.run(async (context) => {
			try {
				await command(context);
				outcome = { text: recordedText(this.session.measurements.at(-1)!), failed: false };
			} catch (error) {
				outcome = { text: (error as Error).message, failed: true };
				throw error;
			}
		});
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
	 */
	move(
		command: (context: AppContext, control?: CommandControl) => Promise<void>,
		action: string
	): void {
		if (!this.preparation.home) return void this.run(command);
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

	/**
	 * Shows a message while a long computation blocks the page.
	 *
	 * @param message - What is being done.
	 * @param work - The computation.
	 */
	async compute(message: string, work: (context: AppContext) => void): Promise<void> {
		await this.run(async (context) => {
			this.progress = message;
			await new Promise((resolve) => setTimeout(resolve, PAINT_DELAY_MS));
			try {
				work(context);
			} finally {
				this.progress = '';
			}
		});
	}

	private refresh(): void {
		const { store, printer, activity } = this.context;
		this.session = store.state;
		this.connection = printer.connectionState;
		this.status = printer.status();
		this.busy = activity.isBusy;
		this.blockers = commandBlockers(this.context);
		this.preparation = preparation(this.context);
		this.gridPoints = plannedGrid(this.context).points.length;
		this.tracker = progressOf(this.session, printerReadiness(this.context));
		const reach = currentReach(this.context);
		if (JSON.stringify(reach) !== JSON.stringify(this.reach)) this.reach = reach;
		if (replanDue(this.session) && !this.busy) void this.planAgain();
	}

	/** A change made while this waits or plans is either included or queues another run. */
	private async planAgain(): Promise<void> {
		if (this.planQueued) return;
		this.planQueued = true;
		await this.compute('Planning…', (context) => {
			// Tape may have been placed while the message was being painted.
			if (replanDue(context.store.state) && !context.activity.isBusy) planTape(context);
		});
		this.planQueued = false;
	}
}
