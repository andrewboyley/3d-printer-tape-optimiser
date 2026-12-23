<!--
	@component The card of one of the five steps, highlighted with the next instruction when current.
	Props: `step` (1–5), `title`, optional `info` snippet with its `infoLabel`, `children`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { progressOf } from '../view-model/steps.ts';
	import { HOSTED } from '../hosted.ts';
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
	const progress = $derived(
		progressOf(app.session, {
			connected: app.connection === 'connected',
			homed: app.status.homedAxes === 'xyz',
			offline: HOSTED
		})
	);
	const current = $derived(progress.current === step);
</script>

<section class={['card', current && 'current']} id="step{step}">
	<h2>
		{step}. {title}
		{#if info}<InfoTip label={infoLabel}>{@render info()}</InfoTip>{/if}
	</h2>
	<div class="next">{current ? `Next: ${progress.next}` : ''}</div>
	{@render children()}
</section>
