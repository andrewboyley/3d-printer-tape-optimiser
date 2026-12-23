<!--
	@component A disclosure with a floating explanation, kept inside the window; closes on Escape or a
	click elsewhere. It opens from an ⓘ, or from a dotted-underlined term, which also works by tapping.
	Props: for an ⓘ, `label` (accessible name) and `children` (explanation); for a term, `term` (the
	word shown) and `text` (explanation). `right` prefers opening towards the left.
-->
<script lang="ts">
	import { tick, type Snippet } from 'svelte';

	let {
		label,
		term,
		text,
		right = false,
		children
	}: {
		label?: string;
		term?: string;
		text?: string;
		right?: boolean;
		children?: Snippet;
	} = $props();
	let details: HTMLDetailsElement;
	let panel: HTMLDivElement;
	/** A term's explanation is only in the page while open, so that it does not join the text around. */
	let open = $state(false);

	function place() {
		if (!details.open) return;
		const anchor = details.getBoundingClientRect();
		const { offsetWidth: width, offsetHeight: height } = panel;
		const limit = document.documentElement.clientWidth - width - 4;
		const left = right ? anchor.right - width : anchor.left;
		const above = anchor.bottom + height > innerHeight && anchor.top >= height;
		panel.style.left = `${Math.max(4, Math.min(left, limit))}px`;
		const top = above ? anchor.top - height : anchor.bottom;
		panel.style.top = `${Math.max(4, Math.min(top, innerHeight - height - 4))}px`;
	}

	async function toggled() {
		open = details.open;
		await tick();
		place();
	}
</script>

<svelte:window
	onkeydown={(event) => event.key === 'Escape' && (details.open = false)}
	onclick={(event) => !details.contains(event.target as Node) && (details.open = false)}
	onresize={place}
	onscrollcapture={place}
/>

<details class="i" bind:this={details} ontoggle={toggled}>
	<summary class={[term && 'term']} aria-label={label} title={open ? undefined : (text ?? label)}>
		{term ?? 'ⓘ'}
	</summary>
	<div bind:this={panel}>
		{#if term}{#if open}{text}{/if}{:else}{@render children?.()}{/if}
	</div>
</details>
