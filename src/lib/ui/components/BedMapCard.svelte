<!--
	@component The map card: view choice, stepping controls, the map and the line plot. No props.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { startOver } from '../../application/session-files.ts';
	import { startOverQuestion } from '../view-model/summaries.ts';
	import { useUi } from '../state/ui.ts';
	import BedMap from './BedMap.svelte';
	import CommandButton from './CommandButton.svelte';
	import LinePlot from './LinePlot.svelte';
	import Stepper from './Stepper.svelte';
	import StripPanel from './StripPanel.svelte';

	const { app, map, screws } = useUi();

	async function restart() {
		if (!confirm(startOverQuestion(app.session))) return;
		await app.run(startOver);
		map.clear();
		app.restarts++;
		await tick();
		const first = document.getElementById('step1');
		first?.focus({ preventScroll: true });
		first?.scrollIntoView();
	}
	const VIEWS = [
		['measured', 'Measured now', 'Colour the map by the latest measured heights'],
		[
			'planned',
			'Predicted after planned tape',
			'Colour the map by the heights expected once the planned strips are on'
		],
		['tape', 'Tape only', 'Colour the map by how much the tape alone raises the surface']
	] as const;
	let width = $state(0);
	let wants3d = $state(false);
	// Screws are added on the flat map.
	const show3d = $derived(wants3d && !screws.adding);
</script>

<section id="mapCard" class="card" bind:clientWidth={width}>
	<div class="head">
		<h2>
			Bed map <span
				class="muted"
				title="Rulers on the map are mm from the bed's left and front edges"
			>
				{show3d ? '3D view' : 'top view, front edge toward you'}
			</span>
		</h2>
		{#if app.session.measurements.length}
			<CommandButton
				id="bStartOver"
				why={app.blockers.session}
				hint="For a new or cleared bed: deletes measurements and strips, keeps settings, after asking"
				onclick={restart}
			>
				Start over…
			</CommandButton>
		{/if}
	</div>
	<div class="views">
		<span role="radiogroup" aria-label="Map or 3D view">
			<label title="Flat map with rulers, for precise work">
				<input type="radio" name="dimension" checked={!show3d} onchange={() => (wants3d = false)} />
				2D
			</label>
			<label title="Turn the bed around and see its shape, heights exaggerated">
				<input type="radio" name="dimension" checked={show3d} onchange={() => (wants3d = true)} />
				3D
			</label>
		</span>
		{#each VIEWS as [value, label, hint] (value)}
			<label title={hint}>
				<input type="radio" name="view" {value} title={hint} bind:group={map.mode} />
				{label}
			</label>
		{/each}
	</div>
	<div id="mapHint" class="next">
		{screws.adding
			? 'Click the map to add a screw. Press "Add on map" again or Esc to finish.'
			: ''}
	</div>
	<Stepper />
	<StripPanel />
	{#if show3d}
		{#await import('./Bed3D.svelte')}
			<p class="muted">Loading the 3D view…</p>
		{:then { default: Bed3D }}
			<Bed3D onback={() => (wants3d = false)} />
		{:catch}
			<p role="alert">The 3D view could not be loaded. Reload the page to try again.</p>
		{/await}
	{:else}
		<BedMap />
	{/if}
	<!-- The card's padding and border are not available to the plot. -->
	<LinePlot width={Math.max(0, width - 24)} />
</section>
