<!--
	@component The map card: view choice, stepping controls, the map and the line plot. No props.
-->
<script lang="ts">
	import { useUi } from '../state/ui.ts';
	import BedMap from './BedMap.svelte';
	import LinePlot from './LinePlot.svelte';
	import Stepper from './Stepper.svelte';
	import StripPanel from './StripPanel.svelte';

	const { map, screws } = useUi();
	const VIEWS = [
		['measured', 'Measured now'],
		['planned', 'Predicted after planned tape'],
		['tape', 'Tape only']
	] as const;
	let width = $state(0);
</script>

<section class="card" bind:clientWidth={width}>
	<h2>Bed map <span class="muted">top view, front edge toward you</span></h2>
	{#each VIEWS as [value, label] (value)}
		<label><input type="radio" name="view" {value} bind:group={map.mode} /> {label}</label>
	{/each}
	<div id="mapHint" class="next">
		{screws.adding
			? 'Click the map to add a screw. Press "Add on map" again or Esc to finish.'
			: ''}
	</div>
	<Stepper />
	<StripPanel />
	<BedMap />
	<!-- The card's padding and border are not available to the plot. -->
	<LinePlot width={Math.max(0, width - 24)} />
</section>
