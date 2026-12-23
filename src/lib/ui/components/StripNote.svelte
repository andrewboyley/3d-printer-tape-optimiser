<!--
	@component A remark about a strip. Each strip it names is a button: pointing at it or focusing it
	highlights that strip, clicking selects it. Props: `note`.
-->
<script lang="ts">
	import type { Note } from '../view-model/strips.ts';
	import { useUi } from '../state/ui.ts';

	let { note }: { note: Note } = $props();
	const { map } = useUi();
</script>

{note.before}{#each note.strips as strip, i (strip.key)}{i ? ', ' : ''}<button
		class="ref"
		aria-label="Show strip {strip.label}"
		title="Show this strip on the map"
		{@attach map.highlight(() => strip.key)}
		onclick={() => map.select(strip.key)}
	>
		{strip.label}
	</button>{/each}{note.after}
