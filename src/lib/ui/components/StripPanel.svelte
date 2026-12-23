<!--
	@component The selected strip's details under the stepper, with its "Placed" button. Keeps its
	height while nothing is selected, so that selecting does not move the map. No props.
-->
<script lang="ts">
	import { placeButtonText, stackingNotes } from '../view-model/strips.ts';
	import { useUi } from '../state/ui.ts';
	import StripFigures from './StripFigures.svelte';

	const { app, map } = useUi();
	const selected = $derived(map.selected);
</script>

{#if app.groups.all.length}
	<section
		id="stripPanel"
		aria-label="Selected strip"
		aria-live="polite"
		style:--c={selected?.colour}
	>
		{#if selected}
			<!-- First, so that it floats beside the figures. -->
			{#if !selected.placed}
				<button
					id="bSelPlaced"
					disabled={app.busy}
					title="Records that you have stuck this strip on"
					onclick={() => map.place(selected)}
				>
					{placeButtonText(selected)}
				</button>
			{/if}
			<StripFigures figures={map.figures(selected)} />
			{#each stackingNotes(selected, app.groups) as note (note)}<div class="note">
					{note}
				</div>{/each}
		{:else}
			<span class="muted">Tap a strip or step with ◀ ▶ to see its details.</span>
		{/if}
	</section>
{/if}
