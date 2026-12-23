<!--
	@component An ⓘ disclosure with a floating explanation; closes on Escape or a click elsewhere.
	Props: `label` (accessible name), `right` (open towards the left), `children` (explanation).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		label,
		right = false,
		children
	}: { label: string; right?: boolean; children: Snippet } = $props();
	let details: HTMLDetailsElement;
</script>

<svelte:window
	onkeydown={(event) => event.key === 'Escape' && (details.open = false)}
	onclick={(event) => !details.contains(event.target as Node) && (details.open = false)}
/>

<details class={['i', right && 'r']} bind:this={details}>
	<summary aria-label={label}>ⓘ</summary>
	<div>{@render children()}</div>
</details>
