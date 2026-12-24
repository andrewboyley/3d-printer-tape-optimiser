<!--
	@component A button that is disabled while there is a reason it cannot work, shown as its title;
	otherwise the title is the hint. A disabled button's description keeps both for screen readers.
	Props: `id`, `why` (reason, `''` when usable), `hint` (what it does), `onclick`, and either `caption`
	(its text, which also names it in the surrounding `CommandGroup`) or `children`; `primary` marks
	the main action of its card.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { joinCommandGroup } from '../state/command-group.ts';

	let {
		id,
		why,
		hint,
		onclick,
		caption,
		primary = false,
		children
	}: {
		id: string;
		why: string;
		hint?: string;
		onclick: () => unknown;
		caption?: string;
		primary?: boolean;
		children?: Snippet;
	} = $props();

	/** Set while what this button started is still going on. */
	let working = $state(false);
	function click() {
		const started = onclick();
		if (!(started instanceof Promise)) return;
		working = true;
		void started.finally(() => (working = false));
	}

	// A button keeps or lacks its caption for life, so joining once is enough.
	// svelte-ignore state_referenced_locally
	if (caption)
		joinCommandGroup({
			get id() {
				return id;
			},
			get caption() {
				return caption;
			},
			get why() {
				return why;
			}
		});
</script>

<button
	{id}
	class={[primary && 'primary']}
	disabled={!!why}
	title={why || hint}
	aria-describedby={why && hint ? `${id}Hint` : undefined}
	aria-busy={working || undefined}
	onclick={click}
>
	{#if children}{@render children()}{:else}{caption}{/if}
</button>
{#if why && hint}<span class="sr-only" id="{id}Hint">{hint} Unavailable: {why}.</span>{/if}
