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
		const first = document.getElementById('step1')!;
		first.querySelector('details')!.open = true;
		first.focus({ preventScroll: true });
		first.scrollIntoView();
	}
	function open3d() {
		wants3d = true;
		failed = false;
		import('./Bed3D.svelte').then(
			(module) => (Bed3D = module.default),
			() => (failed = true)
		);
	}
	const VIEWS = [
		['measured', 'Measured now', 'Colour the map by the heights as last measured'],
		[
			'placed',
			'With placed tape',
			'Colour the map by the heights expected with the tape already on; shows only the next strip to place'
		],
		[
			'planned',
			'With all tape',
			'Colour the map by the heights predicted once all planned strips are on'
		]
	] as const;
	let width = $state(0);
	let wants3d = $state(false);
	let Bed3D = $state.raw<typeof import('./Bed3D.svelte').default>();
	let failed = $state(false);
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
		<div class="dimension" role="radiogroup" aria-label="Map or 3D view">
			<label title="Flat map with rulers, for precise work">
				<input type="radio" name="dimension" checked={!show3d} onchange={() => (wants3d = false)} />
				2D
			</label>
			<label title="Turn the bed around and see its shape, heights exaggerated">
				<input type="radio" name="dimension" checked={show3d} onchange={open3d} />
				3D
			</label>
		</div>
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
			: app.outdated
				? 'Grey strips are the old plan.'
				: ''}
	</div>
	<Stepper />
	<StripPanel />
	{#if show3d}
		{#if Bed3D}
			<Bed3D onback={() => (wants3d = false)} />
		{:else}
			<p role="status" class={[!failed && 'busy']}>
				{failed
					? 'The 3D view could not be loaded. Reload the page to try again.'
					: 'Loading the 3D view…'}
			</p>
		{/if}
	{:else}
		<BedMap />
	{/if}
	<!-- The card's padding and border are not available to the plot. -->
	<LinePlot width={Math.max(0, width - 24)} />
</section>

<style>
	.head h2 {
		min-width: 5rem;
	}
	/* Two joined buttons; the radios stay for keyboards and screen readers. */
	.dimension {
		display: flex;
		margin-bottom: 4px;
	}
	.dimension label {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		margin: 0;
		border: 1px solid #999;
		background: #f4f4f4;
		font-weight: bold;
		cursor: pointer;
	}
	.dimension label:first-child {
		border-radius: 5px 0 0 5px;
	}
	.dimension label:last-child {
		border-radius: 0 5px 5px 0;
	}
	/* The look of a pressed button. */
	.dimension label:has(:checked) {
		z-index: 1;
		background: #d6e7fb;
		border-color: #1a6fd4;
		color: #0b4a91;
		box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.3);
	}
	.dimension label:has(:focus-visible) {
		outline: 3px solid #1a6fd4;
		outline-offset: 2px;
	}
	.dimension input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	/* The map's own caption says where the front is, and the screen needs the height. */
	@media (max-width: 999px) {
		h2 .muted {
			display: none;
		}
	}
</style>
