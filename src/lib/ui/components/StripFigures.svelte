<!--
	@component Title, size, position and effect of a strip; shared by the tooltip and the panel.
	Props: `figures`.
-->
<script lang="ts">
	import type { StripTooltip } from '../view-model/tooltip.ts';

	let { figures }: { figures: StripTooltip } = $props();
</script>

<div class="t">{figures.title}</div>
{figures.size}
<table>
	<tbody>
		{#each figures.rows as row (row.label)}
			<tr><td>{row.label}</td><td>{row.value}</td></tr>
		{/each}
	</tbody>
</table>
{#if figures.note}<div class="note">{figures.note}</div>{/if}
