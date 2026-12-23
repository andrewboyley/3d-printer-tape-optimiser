<!--
	@component Step 1: probe the grid or import Klipper's mesh, grid settings and history. The hosted
	build has no probing controls. No props.
-->
<script lang="ts">
	import { importKlipperMesh } from '../../application/import-klipper-mesh.ts';
	import { importMeshFile } from '../../application/import-mesh-file.ts';
	import { measureGrid, plannedGrid } from '../../application/measure-grid.ts';
	import { gridEstimate, gridSummary } from '../view-model/summaries.ts';
	import { HOSTED } from '../hosted.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import GridHistory from './GridHistory.svelte';
	import InfoTip from './InfoTip.svelte';
	import NumberSetting from './NumberSetting.svelte';
	import StepCard from './StepCard.svelte';
	import WhyLine from './WhyLine.svelte';

	const { app } = useUi();
	const estimate = $derived(
		gridEstimate(plannedGrid(app.live).points.length, app.session.settings)
	);
	let meshFile: HTMLInputElement;

	async function loadMeshFile() {
		const chosen = meshFile.files?.[0];
		if (chosen)
			await app.run(async (context) => importMeshFile(context, await chosen.text(), chosen.name));
		meshFile.value = '';
	}
</script>

{#snippet upload()}
	<div>
		<CommandButton id="bMeshFile" why={app.blockers.meshFile} onclick={() => meshFile.click()}>
			Upload a Klipper mesh file…
		</CommandButton>
		<input
			type="file"
			id="fMeshFile"
			accept=".cfg,.json,.txt"
			hidden
			bind:this={meshFile}
			onchange={loadMeshFile}
		/>
		<InfoTip label="About mesh files">
			No connection needed. After <code>BED_MESH_CALIBRATE</code> and <code>SAVE_CONFIG</code>,
			download <code>printer.cfg</code> from Mainsail or Fluidd (Machine / Configuration files), or
			save <code>http://&lt;printer&gt;/printer/objects/query?bed_mesh</code> as a JSON file. Check the
			bed settings match your printer first.
		</InfoTip>
	</div>
{/snippet}

<StepCard step={1} title="Measure the bed" infoLabel="About measuring">
	{#snippet info()}
		{#if HOSTED}
			With the build plate on and nothing on the bed, run <code>BED_MESH_CALIBRATE</code> on the full
			bed. Check the values under Printer &amp; bed first: the mesh is in printer coordinates. Areas outside
			the mesh are not planned.
		{:else}
			Build plate on, nothing on the bed. Probes a grid in bed coordinates. Areas the probe cannot
			reach (outside the dashed box on the map, caused by the probe's offset from the nozzle) are
			not measured or planned.
		{/if}
	{/snippet}
	<div class="muted">
		{HOSTED ? 'Upload the bed mesh you probed with Klipper.' : 'Plate on, nothing on the bed.'}
	</div>
	{#if HOSTED}
		{@render upload()}
		<WhyLine commands={[['bMeshFile', 'Upload a Klipper mesh file', app.blockers.meshFile]]} />
	{:else}
		<CommandButton
			id="bGrid"
			why={app.blockers.grid}
			hint="Probes the bed at every grid point and records the heights"
			onclick={() => app.measure(measureGrid)}
		>
			Measure grid
		</CommandButton>
		<span
			id="gridInfo"
			class="muted"
			title="Size of the grid and roughly how long probing it takes"
		>
			{estimate}
		</span><br />
		<CommandButton
			id="bMesh"
			why={app.blockers.mesh}
			hint="Records the mesh Klipper already has as a measurement, without probing"
			onclick={() => app.run(importKlipperMesh)}
		>
			Use Klipper's current bed mesh
		</CommandButton>
		<InfoTip label="About mesh import">
			No probing: run <code>BED_MESH_CALIBRATE</code> on the full bed first. For before/after fitting,
			re-run it with the same settings after taping and import again.
		</InfoTip>
		{@render upload()}
		<WhyLine
			commands={[
				['bGrid', 'Measure grid', app.blockers.grid],
				['bMesh', "Use Klipper's current bed mesh", app.blockers.mesh],
				['bMeshFile', 'Upload a Klipper mesh file', app.blockers.meshFile]
			]}
		/>
		<details class="sub">
			<summary title="Where and how the grid is probed">
				Grid settings<span class="sum" id="sumGrid">{gridSummary(app.session.settings)}</span>
			</summary>
			<NumberSetting
				id="s_gx0"
				setting="gridFromX"
				label="Grid X from (mm)"
				hint="Leftmost probe points, mm from the bed's left edge"
			/>
			<NumberSetting
				id="s_gx1"
				setting="gridToX"
				label="to (mm)"
				hint="Rightmost probe points, mm from the left edge; 0 = as far as the probe reaches"
			/><br />
			<NumberSetting
				id="s_gy0"
				setting="gridFromY"
				label="Grid Y from (mm)"
				hint="Frontmost probe points, mm from the bed's front edge"
			/>
			<NumberSetting
				id="s_gy1"
				setting="gridToY"
				label="to (mm)"
				hint="Rearmost probe points, mm from the front edge; 0 = as far as the probe reaches"
			/>
			<InfoTip label="About grid limits" right>
				Bed mm. 0 in "to" = as far as the probe reaches. Always clipped to probe reach.
			</InfoTip><br />
			<NumberSetting
				id="s_nx"
				setting="gridColumns"
				label="Points X"
				min={2}
				hint="Number of probe points from left to right"
			/>
			<NumberSetting
				id="s_ny"
				setting="gridRows"
				label="Points Y"
				min={2}
				hint="Number of probe points from front to back"
			/>
			<NumberSetting
				id="s_samples"
				setting="probeSamples"
				label="Samples per point"
				min={1}
				hint="Times each point is probed; more is slower but less noisy"
			/><br />
			<NumberSetting
				id="s_measTemp"
				setting="measureTemperature"
				label="Bed temperature (°C, 0 = off)"
				hint="Heats the bed to this many °C before probing; 0 leaves the heater off"
				min={0}
			/>
			<NumberSetting
				id="s_soak"
				setting="soakSeconds"
				label="Soak (s)"
				min={0}
				hint="Seconds to wait after heating, so the plate settles before probing"
			/>
		</details>
	{/if}
	<GridHistory />
</StepCard>
