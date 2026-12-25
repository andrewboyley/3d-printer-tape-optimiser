<!--
	@component Loads a mesh Klipper already has, the loaded one or a saved profile, into the paste box.
	Says which mesh it is, and why it cannot be used. Props: `onload`, given the mesh as text.
-->
<script lang="ts">
	import { readKlipperMeshText } from '../../application/import-klipper-mesh.ts';
	import { klipperMeshes, type KlipperMesh } from '../../application/klipper-meshes.ts';
	import { useUi } from '../state/ui.ts';
	import { coverageWarning, meshDescription } from '../view-model/klipper-mesh.ts';
	import CommandButton from './CommandButton.svelte';
	import InfoTip from './InfoTip.svelte';

	let { onload }: { onload: (text: string) => void } = $props();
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

	let failure = $state('');
	$effect(() => {
		void app.restarts;
		failure = '';
	});

	const missing = $derived(
		mesh
			? ''
			: bedMesh
				? 'Klipper has no usable mesh, loaded or saved. Probe one above, or run BED_MESH_CALIBRATE and SAVE_CONFIG'
				: 'the printer config has no [bed_mesh] section'
	);
	const why = $derived(app.blockers.mesh || missing);

	async function load() {
		const saved = mesh.loaded ? undefined : mesh.saved;
		failure = '';
		await app.run(
			async (context) => {
				try {
					onload(await readKlipperMeshText(context, saved));
				} catch (error) {
					failure = (error as Error).message;
					throw error;
				}
			},
			{ doing: 'Reading the mesh from the printer…' }
		);
	}
</script>

{#if !app.blockers.mesh && meshes.length > 1}
	<label title="Which of Klipper's meshes to load">
		Mesh
		<select
			id="klipperMesh"
			title="Which of Klipper's meshes to load"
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
{/if}
<!-- The ⓘ stays beside the button; on a line of its own it would cover it. -->
<div class="withTip">
	<CommandButton
		id="bMesh"
		{why}
		hint="Puts a mesh Klipper already has into the box below; nothing is probed or recorded"
		onclick={load}
	>
		{mesh && !mesh.loaded
			? 'Load this saved mesh into the box'
			: 'Load Klipper’s current mesh into the box'}
	</CommandButton>
	<InfoTip label="About mesh import">
		“Have Klipper probe a new mesh” runs <code>BED_MESH_CALIBRATE</code> with your printer’s mesh settings
		and records the result. Here nothing is probed or sent: the loaded mesh or a saved profile is put
		into the box below, where you say how hot the bed was while it was probed and press Read mesh. Klipper
		loads no profile after a restart. For before/after fitting, use the same way both times.
	</InfoTip>
</div>
<span id="meshWhy" class="muted">{why && `Unavailable: ${why}`}</span>
<div id="meshLoadFailure" class="warn" role="status">{failure}</div>

<style>
	.withTip {
		display: flex;
		align-items: center;
		gap: 4px;
	}
</style>
