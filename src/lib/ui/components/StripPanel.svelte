<!--
	@component The selected strip's details under the stepper, with the buttons to walk through the
	plan: start, mark placed, undo, unmark all. Says what comes next after the last strip. Keeps its height while
	nothing is selected, so that selecting does not move the map. No props.
-->
<script lang="ts">
	import { lineScanOpen, piecesSinceLineScan } from '../../domain/session/state.ts';
	import { describeStrip, numberText, placeButtonText, undoIds } from '../view-model/strips.ts';
	import { useUi } from '../state/ui.ts';
	import StripFigures from './StripFigures.svelte';
	import StripNote from './StripNote.svelte';
	import UnmarkAllButton from './UnmarkAllButton.svelte';

	const { app, map } = useUi();
	const { printerControl } = app.capabilities;
	const selected = $derived(map.selected);
	const next = $derived(app.groups.planned[0]);
	const undo = $derived(undoIds(app.session, selected));
	const undone = $derived(app.session.placed.filter((piece) => undo.includes(piece.id)));
	const pending = $derived(app.session.placed.some((piece) => piece.pending));
	/** The strip is on: its "after" line has to be measured before more go on. */
	const scanNow = $derived(
		printerControl && lineScanOpen(app.session) && piecesSinceLineScan(app.session).length > 0
	);
	const notes = $derived(
		selected ? describeStrip(selected, app.groups, app.session.settings.tapeWidth).notes : []
	);
</script>

<!-- Kept while the first plan is made, so that its arrival does not move the map. -->
{#if app.groups.all.length || app.planning}
	<section
		id="stripPanel"
		aria-label="Selected strip"
		aria-live="polite"
		style:--c={selected?.colour}
	>
		<div class="buttons">
			{#if selected && !selected.placed}
				<button
					id="bSelPlaced"
					class={[selected.key === next?.key && !app.tracker.measureNow && 'primary']}
					disabled={app.busy || app.outdated}
					title={app.outdated
						? 'Unavailable until the new plan is there: this strip may change'
						: 'Records that you have stuck this strip on'}
					onclick={() => map.place(selected)}
				>
					{placeButtonText(selected)}
				</button>
			{:else if !selected && next}
				<button
					id="bSelStart"
					class={[!app.tracker.measureNow && 'primary']}
					title="Selects the first strip to stick on"
					onclick={() => map.select(next.key)}
				>
					Start with strip {next.label}
				</button>
			{/if}
			{#if undo.length}
				<button
					id="bSelUndo"
					disabled={app.busy}
					title="Not stuck on after all: puts it back in the plan"
					onclick={() => map.unplace(undo)}
				>
					Undo ✓{numberText(undone)}
				</button>
			{/if}
			<UnmarkAllButton id="bSelUnmarkAll" />
		</div>
		{#if app.outdated}
			<div class="next now">
				{app.planFailure
					? 'This plan is out of date: see step 2.'
					: 'Old plan: wait for the new one.'}
			</div>
		{:else if app.stripsChanged}
			<div class="next now">The strips to place have changed: check any you have cut.</div>
		{:else if !next && app.planning}
			<span class="muted">Planning the tape…</span>
		{:else if !next}
			<div class="next">{pending ? 'All strips placed. ' : ''}Next: {app.tracker.next}</div>
		{:else if app.tracker.measureNow}
			<div class="next now">Next: measure again before adding more.</div>
		{:else if scanNow}
			<div class="next">Next: {app.tracker.next}</div>
		{/if}
		{#if selected}
			<StripFigures figures={map.figures(selected)} />
			{#each notes as note, i (i)}
				<div class="note"><StripNote {note} /></div>
			{/each}
		{:else if next}
			<span class="muted">Or tap a strip on the map to see its details.</span>
		{/if}
	</section>
{/if}
