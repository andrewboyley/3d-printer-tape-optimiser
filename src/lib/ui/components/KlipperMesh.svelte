<!--
	@component Records a mesh Klipper already has: the loaded one or a saved profile. Says which mesh it
	is before, what was recorded after, and why it cannot be used. No props.
-->
<script lang="ts">
	import { importKlipperMesh } from '../../application/import-klipper-mesh.ts';
	import { klipperMeshes, type KlipperMesh } from '../../application/klipper-meshes.ts';
	import { suggestedBedTemperature, temperatureBlocker } from '../../application/record-mesh.ts';
	import { switchLosesData } from '../../domain/session/state.ts';
	import type { Outcome } from '../state/app-state.svelte.ts';
	import { useUi } from '../state/ui.ts';
	import { coverageWarning, meshDescription } from '../view-model/klipper-mesh.ts';
	import { exampleSwitchQuestion } from '../view-model/summaries.ts';
	import CommandButton from './CommandButton.svelte';
	import InfoTip from './InfoTip.svelte';
	import ProbedTemperature from './ProbedTemperature.svelte';

	const { app } = useUi();
	// The same object until Klipper reports a change, so temperature updates cost nothing here.
	const bedMesh = $derived(app.status.bedMesh);
	const meshes = $derived.by(() => {
		void app.session; // areas follow the bed settings
		const reported = bedMesh;
		return app.call((context) => klipperMeshes(context, reported));
	});
	const key = (mesh: KlipperMesh) => `${mesh.loaded}:${mesh.name}`;
	let chosen = $state('');
	const mesh = $derived(meshes.find((one) => key(one) === chosen) ?? meshes[0]);

	/** `undefined` while untouched, so that the suggestion shows. */
	let typedTemperature = $state<number | null>();
	const temperature = $derived(
		typedTemperature === undefined
			? (suggestedBedTemperature(app.session) ?? (app.status.bedTarget || undefined))
			: (typedTemperature ?? undefined)
	);
	let outcome = $state.raw<Outcome>();
	$effect(() => {
		void app.restarts;
		typedTemperature = undefined;
		outcome = undefined;
	});

	const missing = $derived(
		mesh
			? ''
			: bedMesh
				? 'Klipper has no usable mesh, loaded or saved. Probe one above, or run BED_MESH_CALIBRATE and SAVE_CONFIG'
				: 'the printer config has no [bed_mesh] section'
	);
	const unavailable = $derived(app.blockers.mesh || missing);
	const why = $derived(unavailable || temperatureBlocker(temperature));

	async function record() {
		if (switchLosesData(app.session, false) && !confirm(exampleSwitchQuestion(app.session, false)))
			return;
		const saved = mesh.loaded ? undefined : mesh.saved;
		outcome = await app.record((context) => importKlipperMesh(context, temperature!, saved), {
			doing: 'Reading the mesh from the printer…'
		});
		if (!outcome.failed) typedTemperature = undefined;
	}
</script>

{#if !app.blockers.mesh && meshes.length > 1}
	<label title="Which of Klipper's meshes to record">
		Mesh
		<select
			id="klipperMesh"
			title="Which of Klipper's meshes to record"
			value={key(mesh)}
			onchange={(event) => (chosen = event.currentTarget.value)}
		>
			{#each meshes as one (key(one))}
				<option value={key(one)}>{one.loaded ? 'Loaded' : 'Saved'}: {one.name}</option>
			{/each}
		</select>
	</label>
{/if}
{#if !app.blockers.mesh && mesh}
	<div id="klipperMeshInfo">{meshDescription(mesh)}</div>
	<div class="warn" role="status">{coverageWarning(mesh, app.reach)}</div>
	<ProbedTemperature
		id="klipperTemp"
		value={temperature}
		oninput={(value) => (typedTemperature = value)}
	/>
{/if}
<!-- The ⓘ stays beside the button; on a line of its own it would cover it. -->
<div class="withTip">
	<CommandButton
		id="bMesh"
		{why}
		hint="Records a mesh Klipper already has as a measurement, without probing"
		onclick={record}
	>
		{mesh && !mesh.loaded ? 'Use this saved mesh' : 'Use Klipper’s current bed mesh'}
	</CommandButton>
	<InfoTip label="About mesh import">
		“Probe Klipper’s bed mesh” runs <code>BED_MESH_CALIBRATE</code> with your printer’s mesh settings
		and records the result. Here nothing is probed or sent: this records the loaded mesh or a saved profile.
		Klipper loads no profile after a restart. Say how hot the bed was while it was probed; for before/after
		fitting, use the same way both times.
	</InfoTip>
</div>
<span id="meshWhy" class="muted">{why && `Unavailable: ${why}`}</span>
<div id="klipperMeshOutcome" class={outcome?.failed ? 'warn' : 'ok'} role="status">
	{outcome?.text}
</div>

<style>
	.withTip {
		display: flex;
		align-items: center;
		gap: 4px;
	}
</style>
