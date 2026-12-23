<!--
	@component A button that is disabled while there is a reason it cannot work, shown as its title;
	otherwise the title is the hint. A disabled button's description keeps both for screen readers.
	Props: `id`, `why` (reason, `''` when usable), `hint` (what it does), `onclick`, `children`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		id,
		why,
		hint,
		onclick,
		children
	}: {
		id: string;
		why: string;
		hint?: string;
		onclick: () => unknown;
		children: Snippet;
	} = $props();
</script>

<button
	{id}
	disabled={!!why}
	title={why || hint}
	aria-describedby={why && hint ? `${id}Hint` : undefined}
	{onclick}
>
	{@render children()}
</button>
{#if why && hint}<span class="sr-only" id="{id}Hint">{hint} Unavailable: {why}.</span>{/if}
