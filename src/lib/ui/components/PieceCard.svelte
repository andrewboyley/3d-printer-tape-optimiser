<!--
	@component Compact card of one strip: number, size, position, notes and its actions. Hovering
	highlights it on the map; clicking it (or its number) selects it without moving the page.
	Props: `group`, the strip.
-->
<script lang="ts">
	import { removeStrip } from '../../application/pieces.ts';
	import {
		describeStrip,
		isPending,
		pieceName,
		placeButtonText,
		type StripGroup
	} from '../view-model/strips.ts';
	import { useUi } from '../state/ui.ts';
	import PositionEditor from './PositionEditor.svelte';
	import StripNote from './StripNote.svelte';

	let { group }: { group: StripGroup } = $props();
	const { app, map } = useUi();
	const { printerControl } = app.capabilities;
	const text = $derived(describeStrip(group, app.groups, app.session.settings.tapeWidth));
	const selected = $derived(map.selected?.key === group.key);
	const next = $derived(
		app.groups.planned[0]?.key === group.key && !group.placed && !app.tracker.measureNow
	);

	function click(event: MouseEvent) {
		if (!(event.target as Element).closest('button,input,summary,details')) map.toggle(group.key);
	}
</script>

<!-- The number button gives keyboard users the same selection. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
	class={['piece', next && 'next', map.hovered === group.key && 'hi', selected && 'sel']}
	style:--c={group.colour}
	data-hi={group.key}
	onclick={click}
	{@attach map.highlight(() => group.key)}
>
	<button
		class="num"
		aria-label="Select strip {group.label}"
		aria-pressed={selected}
		{@attach map.highlight(() => group.key)}
		title={group.placed ? 'Placed; click to show it on the map' : 'Show this strip on the map'}
		onclick={() => map.toggle(group.key)}
	>
		{group.label}
	</button>
	<div class="body">
		<div class="dim" title="Length × width in mm, and the direction the strip runs">
			{text.size}
		</div>
		<div class="where" title="Strip's left and front sides, from the bed's left and front edges">
			left <b>{text.left}</b> · front <b>{text.front}</b> <span class="muted">mm</span>
		</div>
		{#if text.notes.length}
			<div class="note">
				{#each text.notes as note, i (i)}{i ? ' · ' : ''}<StripNote {note} />{/each}
			</div>
		{/if}
		{#if group.placed}
			{#if isPending(group)}
				<div class="note">
					{printerControl
						? 'not measured yet: re-measure in step 1 (or finish an open line scan in step 3)'
						: 'not measured yet: paste a new mesh in step 1'}
				</div>
			{/if}
			{#if group.items.some((piece) => 'pending' in piece && !piece.pending)}
				<div class="muted">Measured. Peeled off? Start over and measure again.</div>
			{/if}
			{#each group.items as piece (piece.id)}
				<PositionEditor
					{piece}
					name={group.items.length > 1 ? pieceName(group, piece) : undefined}
				/>
			{/each}
		{/if}
	</div>
	{#if group.placed}
		<div class="actions">
			{#each group.items as piece (piece.id)}
				{#if 'pending' in piece && piece.pending}
					<button
						title="Deletes this layer because you peeled it off (only possible before the next measurement)"
						disabled={app.busy}
						onclick={() => app.run((context) => removeStrip(context, piece.id))}
					>
						Peeled off {pieceName(group, piece)}
					</button>
				{/if}
			{/each}
		</div>
	{:else}
		<button
			class={[next && 'primary']}
			disabled={app.busy}
			title="Records that you have stuck this strip on"
			onclick={() => map.place(group)}
		>
			{placeButtonText(group)}
		</button>
	{/if}
</div>
