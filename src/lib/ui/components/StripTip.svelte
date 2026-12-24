<!--
	@component Floating figures of the hovered strip, kept inside the map box.
	Props: `tip` (contents), `colour`, `x`/`y` (pointer position in the box), `width`/`height` of the box.
-->
<script lang="ts">
	import type { StripTooltip } from '../view-model/tooltip.ts';
	import StripFigures from './StripFigures.svelte';

	let {
		tip,
		colour,
		x,
		y,
		width,
		height
	}: {
		tip: StripTooltip;
		colour: string;
		x: number;
		y: number;
		width: number;
		height: number;
	} = $props();
	let ownWidth = $state(0);
	let ownHeight = $state(0);
	const left = $derived(Math.max(0, Math.min(x + 16, width - ownWidth - 4)));
	const top = $derived(y + 16 + ownHeight > height ? Math.max(0, y - ownHeight - 12) : y + 16);
</script>

<div
	id="tip"
	role="tooltip"
	style:--c={colour}
	style:left="{left}px"
	style:top="{top}px"
	bind:offsetWidth={ownWidth}
	bind:offsetHeight={ownHeight}
>
	<StripFigures figures={tip} />
</div>
