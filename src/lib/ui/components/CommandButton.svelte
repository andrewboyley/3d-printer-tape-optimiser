<!--
	@component A button that is disabled while there is a reason it cannot work, shown as its title.
	Props: `id`, `why` (reason, `''` when usable), `onclick`, `children`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		id,
		why,
		onclick,
		children
	}: { id: string; why: string; onclick: () => unknown; children: Snippet } = $props();
</script>

<button {id} disabled={!!why} title={why || undefined} {onclick}>{@render children()}</button>
