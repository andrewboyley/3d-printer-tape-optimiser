<!--
	@component Title, size, position and effect of a strip; shared by the tooltip and the panel.
	Props: `figures`.
-->
<script lang="ts">
	import type { StripTooltip } from '../view-model/tooltip.ts';

	let { figures }: { figures: StripTooltip } = $props();
	const HINTS: Record<string, string> = {
		'left side': "Distance from the bed's left edge to the strip's left side",
		'front side': "Distance from the bed's front edge to the strip's front side",
		'right / back': "The strip's far sides, from the left and front edges",
		'raises up to': 'Height the middle of a wide strip would add; narrow strips add less'
	};
	/** The other row is the map's height under the strip. */
	const UNDER = 'Average (lowest … highest) height on the map under this strip';
</script>

<div class="t">{figures.title}</div>
{figures.size}
<table>
	<tbody>
		{#each figures.rows as row (row.label)}
			<tr title={HINTS[row.label] ?? UNDER}><td>{row.label}</td><td>{row.value}</td></tr>
		{/each}
	</tbody>
</table>
{#if figures.note}<div class="note">{figures.note}</div>{/if}
