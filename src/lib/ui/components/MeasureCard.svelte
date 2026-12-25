<!--
	@component Step 1: probe the grid or take a mesh, grid settings and history. The hosted build has
	no probing controls. No props.
-->
<script lang="ts">
	import { probeKlipperMesh } from '../../application/import-klipper-mesh.ts';
	import { measureGrid } from '../../application/measure-grid.ts';
	import { preparation, type CommandControl } from '../../application/prepare.ts';
	import type { AppContext } from '../../application/context.ts';
	import { preparationQuestion } from '../view-model/confirmations.ts';
	import { switchLosesData } from '../../domain/session/state.ts';
	import { exampleSwitchQuestion, gridEstimate, gridSummary } from '../view-model/summaries.ts';
	import { temperatureWarning } from '../view-model/reports.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import CommandGroup from './CommandGroup.svelte';
	import GridHistory from './GridHistory.svelte';
	import InfoTip from './InfoTip.svelte';
	import KlipperMesh from './KlipperMesh.svelte';
	import MeshInput from './MeshInput.svelte';
	import NumberSetting from './NumberSetting.svelte';
	import StepCard from './StepCard.svelte';

	const { app } = useUi();
	let box = $state<MeshInput>();
	const { printerControl } = app.capabilities;
	const estimate = $derived(gridEstimate(app.gridPoints, app.preparation));
	/** One dialog for everything, including what the new measurement replaces. */
	function start(
		measurement: (context: AppContext, control: CommandControl) => Promise<void>,
		action: string,
		warning: string
	) {
		// Asked afresh: the bed has been hot a little longer than at the last status.
		const confirmed = app.call(preparation);
		const replaces = switchLosesData(app.session, false)
			? `${exampleSwitchQuestion(app.session, false)}\n\n`
			: '';
		const lost = warning && `${warning}\n\n`;
		if (confirm(replaces + lost + preparationQuestion(confirmed, action)))
			void app.measure((context, control) => measurement(context, { ...control, confirmed }));
	}
	// Derived, so that the section is opened when this becomes due and not at every status update.
	const klipperDue = $derived(app.comparison.by === 'klipper');
	const temperature = $derived(
		temperatureWarning(app.session, app.session.settings.measureTemperature)
	);
	// A grid and a mesh are not compared anyway, so only the action that can compare warns of the heat.
	const gridWarning = $derived(
		app.comparison.grid ||
			(app.comparison.by === 'grid' && temperature ? `Heat bed to: ${temperature}` : '')
	);
	const klipperWarning = $derived(
		app.comparison.klipper ||
			(app.comparison.by === 'klipper' && temperature ? `Heat bed to: ${temperature}` : '')
	);
	// `MeshInput` draws this button itself.
	const meshFile = $derived<[string, string, string][]>([
		['bMeshFile', 'Open a mesh file', app.blockers.meshFile]
	]);
</script>

<StepCard step={1} title="Measure the bed" infoLabel="About measuring">
	{#snippet info()}
		{#if printerControl}
			Build plate on, nothing on the bed. Probes a grid in bed coordinates. Areas the probe cannot
			reach (outside the dashed box on the map, caused by the probe's offset from the nozzle) are
			not measured. Tape may run past the measured area to the plate’s edges: it is planned from the
			nearest points, and how flat that border ends up cannot be predicted or checked, so measure as
			close to the edges as the probe reaches. Set “Heat bed to” and “Soak” to your printing
			temperature and use them every time: heights taken hot and cold cannot be compared. The app
			restarts, heats, homes and levels as needed, after asking. The bed stays hot after measuring,
			so a measurement soaks only for what the bed has not already had; the lifted sheet cools
			meanwhile, so put it back a few minutes before measuring.
		{:else}
			With the build plate on and nothing on the bed, probe a mesh over the full bed with your
			printer. Check the values under Printer &amp; bed first: the mesh is in printer coordinates.
			Tape may run past the mesh to the plate’s edges: it is planned from the nearest points, and
			how flat that border ends up cannot be predicted or checked, so probe as close to the edges as
			your printer reaches. Heights taken hot and cold cannot be compared, so say how hot the bed
			was.
		{/if}
	{/snippet}
	<div class="muted">
		{printerControl
			? 'Plate on, nothing on the bed. After taping, put the sheet back a few minutes before measuring.'
			: 'Heat the bed to printing temperature and let it soak, the same way every time. Then probe and paste the mesh.'}
	</div>
	{#if printerControl}
		<CommandGroup>
			<CommandButton
				id="bGrid"
				primary={app.comparison.by !== 'klipper'}
				why={app.blockers.grid}
				hint="Restarts, heats, homes and levels as needed, then probes every grid point and records the heights"
				onclick={() => start(measureGrid, `probe ${app.gridPoints} points`, app.comparison.grid)}
				caption="Measure grid"
			/>
			<span
				id="gridInfo"
				class="muted"
				title="Size of the grid and roughly how long probing it takes"
			>
				{estimate}
			</span>
			<div>
				<NumberSetting
					id="s_measTemp"
					setting="measureTemperature"
					label="Heat bed to (°C, 0 = off)"
					hint="Heats the bed to this many °C before the app probes; 0 leaves the heater off"
				/>
				<NumberSetting
					id="s_soak"
					setting="soakSeconds"
					label="Soak (s)"
					hint="Seconds the bed must have been at temperature before probing; time it already has counts"
				/>
			</div>
			{#if app.session.settings.measureTemperature === 0}
				<div id="coldHint" class="muted">
					Heating is off. Set “Heat bed to” to your printing temperature and add a soak, and probe
					the same way every time.
				</div>
			{/if}
			<div class="warn" role="status">
				{gridWarning}
			</div>
		</CommandGroup>
		<!-- Open while there is no printer, when this is the only way in, and when Klipper’s is due. -->
		<details
			class="sub"
			id="ownMesh"
			open={app.connection === 'disconnected'}
			{@attach (details) => {
				// Only ever opens: closing after the measurement would hide what was recorded.
				if (klipperDue) details.open = true;
			}}
		>
			<summary
				title="Measure with a bed mesh instead of the grid: have Klipper probe one (heats and moves the printer), or load or paste one already probed (sends nothing)"
			>
				Use a bed mesh instead<span class="sum">Klipper’s, paste or file</span>
			</summary>
			<CommandGroup others={meshFile}>
				{#if app.status.bedMesh}
					<CommandButton
						id="bMeshProbe"
						primary={app.comparison.by === 'klipper'}
						why={app.blockers.meshProbe}
						hint="Heats, homes and levels as needed, has Klipper run BED_MESH_CALIBRATE and records the result. The mesh stays loaded in Klipper but is not saved"
						onclick={() =>
							start(probeKlipperMesh, 'run BED_MESH_CALIBRATE', app.comparison.klipper)}
						caption="Have Klipper probe a new mesh"
					/>
					<div class="muted">
						Choose this if your earlier measurements are Klipper meshes. It probes the points now
						set in [bed_mesh] in printer.cfg; if those have changed, the two can’t be compared.
					</div>
					<div class="warn" role="status">{klipperWarning}</div>
				{/if}
				<KlipperMesh onload={(mesh) => box?.load(mesh)} />
				{#key app.restarts}<MeshInput bind:this={box} />{/key}
			</CommandGroup>
		</details>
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
				hint="Number of probe points from left to right"
			/>
			<NumberSetting
				id="s_ny"
				setting="gridRows"
				label="Points Y"
				hint="Number of probe points from front to back"
			/>
			<NumberSetting
				id="s_samples"
				setting="probeSamples"
				label="Samples per point"
				hint="Times each point is probed; more is slower but less noisy"
			/>
		</details>
	{:else}
		<CommandGroup others={meshFile}>
			{#key app.restarts}<MeshInput />{/key}
		</CommandGroup>
	{/if}
	<GridHistory />
</StepCard>
