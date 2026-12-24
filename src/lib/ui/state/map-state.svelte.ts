/** @module What the user looks at on the map: view mode, hovered and selected strip. */
import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';
import { placeStrip, unplaceStrip } from '../../application/pieces.ts';
import { heightMapOf, type MapMode } from '../view-model/height-map.ts';
import { nextKey, shownGroups } from '../view-model/shown-strips.ts';
import { steppedKey, type StripGroup } from '../view-model/strips.ts';
import { tapeModelOf } from '../../domain/session/state.ts';
import { stripTooltip, type StripTooltip } from '../view-model/tooltip.ts';
import type { AppState } from './app-state.svelte.ts';

/** Selection never moves the page: the user stays where they are looking. */
export class MapState {
	/** Whether the tape view is chosen rather than the measured heights. */
	tape = $state(false);
	/** In the tape view: leave out the strips still to place. */
	onlyPlaced = $state(false);
	mode: MapMode = $derived(!this.tape ? 'measured' : this.onlyPlaced ? 'placed' : 'planned');
	hovered = $state<string | null>(null);
	private selectedKey = $state<string | null>(null);

	/** The height map as shown, `null` before the first measurement. */
	heights = $derived.by(() => heightMapOf(this.app.session, this.mode));

	/** The strips the bed shows. */
	shown = $derived.by(() =>
		shownGroups(this.app.groups, this.mode, [this.selected?.key, this.hovered])
	);
	/** The strip to mark as next, if any. */
	next = $derived.by(() => nextKey(this.app.groups, this.mode));
	/** Tells the plan the view was last chosen for. */
	private plan: readonly number[] | undefined;

	/** @param app - Source of the strips. */
	constructor(private readonly app: AppState) {
		this.followPlan();
		app.onSessionChange(() => this.followPlan());
	}

	/**
	 * @param group - A strip.
	 * @returns Its figures on the shown map, for the tooltip and the panel.
	 */
	figures(group: StripGroup): StripTooltip {
		const { session, groups } = this.app;
		return stripTooltip(group, {
			plannedCount: groups.planned.length,
			map: this.heights,
			rollWidth: session.settings.tapeWidth,
			layerHeight: tapeModelOf(session).height
		});
	}

	/** The selected strip, if it still exists. */
	get selected(): StripGroup | undefined {
		return this.app.groups.all.find((group) => group.key === this.selectedKey);
	}

	/**
	 * Highlights a strip while its element is under the mouse or has keyboard focus, and no longer
	 * once the element is gone.
	 *
	 * @param key - The element's strip.
	 * @returns An attachment for the element.
	 */
	highlight(key: () => string): Attachment<HTMLElement> {
		return (node) => {
			let shown: string | null = null;
			const show = () => (this.hovered = shown = key());
			const hide = () => {
				if (!shown) return;
				shown = null;
				// Back to the card around it, if the mouse is still there.
				const card = node.parentElement?.closest<HTMLElement>('[data-hi]');
				this.hovered = card?.matches(':hover') ? card.dataset.hi! : null;
			};
			const off = [
				on(node, 'pointerenter', (event) => event.pointerType === 'mouse' && show()),
				on(node, 'pointerleave', hide),
				on(node, 'focus', () => node.matches(':focus-visible') && show()),
				on(node, 'blur', hide)
			];
			return () => {
				for (const stop of off) stop();
				if (shown && this.hovered === shown) this.hovered = null;
			};
		};
	}

	/** A new plan shows what it will do; without one there is the measurement to look at. */
	private followPlan(): void {
		const { planSummary, planned } = this.app.session;
		if (planSummary?.residual === this.plan) return;
		this.plan = planSummary?.residual;
		this.tape = !!this.plan && planned.length > 0;
		this.onlyPlaced = false;
	}

	/** Forgets what was looked at, for a new bed or session. */
	clear(): void {
		this.tape = false;
		this.onlyPlaced = false;
		this.plan = undefined;
		this.followPlan();
		this.hovered = null;
		this.selectedKey = null;
	}

	/** @param key - Strip to select and show, `null` for none. */
	select(key: string | null): void {
		this.selectedKey = key;
		if (key) this.tape = true;
	}

	/** @param key - Selects the strip, or clears the selection if it is selected and on the map. */
	toggle(key: string | null): void {
		this.select(key === this.selectedKey && this.tape ? null : key);
	}

	/** @param direction - Next or previous strip. */
	step(direction: 1 | -1): void {
		this.select(steppedKey(this.app.groups.all, this.selected?.key ?? null, direction));
	}

	/**
	 * Marks every layer of a planned strip placed. When stepping through, moves on to the next one.
	 *
	 * @param group - Planned strip.
	 */
	async place(group: StripGroup): Promise<void> {
		const wasSelected = this.selected?.key === group.key;
		await this.app.run((context) => {
			for (const { id } of group.items) placeStrip(context, id);
		});
		// The hovered card is gone, so it never reports the pointer leaving.
		this.hovered = null;
		if (wasSelected) this.select(this.app.groups.planned[0]?.key ?? null);
	}

	/**
	 * Takes back "placed" marks and selects that strip.
	 *
	 * @param ids - Not yet measured pieces of one strip.
	 */
	async unplace(ids: readonly number[]): Promise<void> {
		await this.app.run((context) => {
			for (const id of ids.toReversed()) unplaceStrip(context, id);
		});
		const undone = this.app.groups.planned.find((group) =>
			group.items.some((piece) => ids.includes(piece.id))
		);
		this.select(undone?.key ?? null);
	}
}
