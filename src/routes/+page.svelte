<!--
	@component The planner's only page: builds the application and lays out its cards.
-->
<script lang="ts">
	import '#lib/ui/styles.css';
	import { createUi } from '#lib/ui/composition.ts';
	import AppHeader from '#lib/ui/components/AppHeader.svelte';
	import BedMapCard from '#lib/ui/components/BedMapCard.svelte';
	import BedSettingsCard from '#lib/ui/components/BedSettingsCard.svelte';
	import CalibrateCard from '#lib/ui/components/CalibrateCard.svelte';
	import HowItWorks from '#lib/ui/components/HowItWorks.svelte';
	import LogCard from '#lib/ui/components/LogCard.svelte';
	import MeasureCard from '#lib/ui/components/MeasureCard.svelte';
	import PlaceCard from '#lib/ui/components/PlaceCard.svelte';
	import PlanCard from '#lib/ui/components/PlanCard.svelte';
	import PrinterCard from '#lib/ui/components/PrinterCard.svelte';
	import SessionCard from '#lib/ui/components/SessionCard.svelte';
	import StepTracker from '#lib/ui/components/StepTracker.svelte';
	import VerifyCard from '#lib/ui/components/VerifyCard.svelte';
	import { HOSTED } from '#lib/ui/hosted.ts';
	import { provideUi } from '#lib/ui/state/ui.ts';
	import { stepDirection, type KeyPress } from '#lib/ui/view-model/keyboard.ts';

	const ui = provideUi(createUi());
	let barHeight = $state(0);

	function keys(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			ui.screws.adding = false;
			ui.map.select(null);
			return;
		}
		const direction = stepDirection(event as KeyPress);
		if (!direction || !ui.app.groups.all.length) return;
		event.preventDefault();
		ui.map.step(direction);
	}
</script>

<svelte:window onkeydown={keys} />

<div style:display="contents" style:--bar="{barHeight}px">
	<AppHeader bind:height={barHeight} />
	<main>
		<div id="left">
			<BedMapCard />
		</div>
		<div id="right">
			<StepTracker />
			{#if !HOSTED}<PrinterCard />{/if}
			<BedSettingsCard />
			<MeasureCard />
			<PlanCard />
			<CalibrateCard />
			<PlaceCard />
			<VerifyCard />
			<SessionCard />
			<LogCard />
			<HowItWorks />
		</div>
	</main>
	<footer>
		Made by <a href="https://www.andrewboyley.co.za" target="_blank" rel="noopener">
			Andrew Boyley
		</a>
	</footer>
</div>
