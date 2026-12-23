<!--
	@component The collapsible card of one of the five steps, highlighted with the next instruction when current.
	Props: `step` (1–5), `title`, optional `info` snippet with its `infoLabel`, `children`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { useUi } from '../state/ui.ts';
	import InfoTip from './InfoTip.svelte';

	let {
		step,
		title,
		infoLabel = '',
		info,
		children
	}: {
		step: number;
		title: string;
		infoLabel?: string;
		info?: Snippet;
		children: Snippet;
	} = $props();
	const { app } = useUi();
	const current = $derived(app.tracker.current === step);
</script>

<section class={['card', current && 'current']} id="step{step}" tabindex="-1">
	<details open>
		<summary title="Show or hide this step"><h2>{step}. {title}</h2></summary>
		<div class="next">{current ? `Next: ${app.tracker.next}` : ''}</div>
		{@render children()}
	</details>
	<!-- Beside the summary, not in it: a control inside another cannot be reached by screen readers. -->
	{#if info}
		<div class="cardInfo"><InfoTip label={infoLabel} right>{@render info()}</InfoTip></div>
	{/if}
</section>
