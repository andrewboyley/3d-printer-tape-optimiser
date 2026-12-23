<!--
	@component Collapsible "Printer & bed" settings: geometry, probe offset, edge check, screws.
	No props.
-->
<script lang="ts">
	import { bedSummary } from '../view-model/summaries.ts';
	import { useUi } from '../state/ui.ts';
	import EdgeCheck from './EdgeCheck.svelte';
	import InfoTip from './InfoTip.svelte';
	import NumberSetting from './NumberSetting.svelte';
	import ScrewEditor from './ScrewEditor.svelte';

	const { app } = useUi();
	const { printerControl } = app.capabilities;
</script>

<section class="card">
	<details id="cardBed">
		<summary title="Plate size and position, probe offset, edge check and levelling screws">
			Printer &amp; bed<span class="sum" id="sumBed">{bedSummary(app.session.settings)}</span>
		</summary>
		<h3>
			Bed size and position
			<InfoTip label="About bed coordinates">
				Bed coordinates are mm from the bed's LEFT and FRONT edges.
				{#if printerControl}
					Size is filled from the printer's axis limits on first connect; correct it to the real
					plate size and edge positions. The area the probe can measure = the printer's travel
					limits shifted by the probe offset. Travel limits and probe offset are read from Klipper
					on connect.
				{:else}
					Enter the real plate size and edge positions. The probe offset is <code>x_offset</code>
					and <code>y_offset</code> of the probe section in <code>printer.cfg</code>.
				{/if}
			</InfoTip>
		</h3>
		{#if !printerControl}
			<div class="muted">
				Enter these by hand before pasting a mesh: the mesh is in printer coordinates.
			</div>
		{/if}
		<NumberSetting
			id="s_BW"
			setting="bedWidth"
			label="Bed width X (mm)"
			hint="Real width of the plate, left to right"
		/>
		<NumberSetting
			id="s_BD"
			setting="bedDepth"
			label="Bed depth Y (mm)"
			hint="Real depth of the plate, front to back"
		/><br />
		<NumberSetting
			id="s_offX"
			setting="originX"
			label="Printer X of left edge (mm)"
			step={0.5}
			hint="Printer X coordinate at which the nozzle is over the plate's left edge"
		/>
		<NumberSetting
			id="s_offY"
			setting="originY"
			label="Printer Y of front edge (mm)"
			hint="Printer Y coordinate at which the nozzle is over the plate's front edge"
			step={0.5}
		/><br />
		<NumberSetting
			id="s_probeX"
			setting="probeOffsetX"
			label="Probe offset X (mm)"
			step={0.1}
			hint="How far the probe sits right of the nozzle (negative: left); Klipper's x_offset"
		/>
		<NumberSetting
			id="s_probeY"
			setting="probeOffsetY"
			label="Probe offset Y (mm)"
			step={0.1}
			hint="How far the probe sits behind the nozzle (negative: in front); Klipper's y_offset"
		/>
		<EdgeCheck />
		<ScrewEditor />
	</details>
</section>
