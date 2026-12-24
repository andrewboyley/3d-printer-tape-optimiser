<!--
	@component Step 1: probe the grid or take a mesh, grid settings and history. The hosted build has
	no probing controls. No props.
-->
<script lang="ts">
	import { importKlipperMesh, probeKlipperMesh } from '../../application/import-klipper-mesh.ts';
	import { measureGrid } from '../../application/measure-grid.ts';
	import { suggestedBedTemperature, temperatureBlocker } from '../../application/record-mesh.ts';
	import type { CommandControl } from '../../application/prepare.ts';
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
	import MeshInput from './MeshInput.svelte';
	import NumberSetting from './NumberSetting.svelte';
	import ProbedTemperature from './ProbedTemperature.svelte';
	import StepCard from './StepCard.svelte';

	const { app } = useUi();
	const { printerControl } = app.capabilities;
	const estimate = $derived(gridEstimate(app.gridPoints, app.session.settings));
	const mayReplace = () =>
		!switchLosesData(app.session, false) || confirm(exampleSwitchQuestion(app.session, false));
	/** One dialog for everything, including what the new measurement replaces. */
	function start(
		measurement: (context: AppContext, control: CommandControl) => Promise<void>,
		action: string
	) {
		const confirmed = app.preparation;
		const replaces = switchLosesData(app.session, false)
			? `${exampleSwitchQuestion(app.session, false)}\n\n`
			: '';
		if (confirm(replaces + preparationQuestion(confirmed, action)))
			void app.measure((context, control) => measurement(context, { ...control, confirmed }));
	}
	/** For Klipper's mesh; `undefined` while untouched, so that the suggestion shows. */
	let typedTemperature = $state<number | null>();
	const temperature = $derived(
		typedTemperature === undefined
			? (suggestedBedTemperature(app.session) ?? (app.status.bedTarget || undefined))
			: (typedTemperature ?? undefined)
	);
	// After a mesh, a grid starts a new baseline whatever its temperature.
	$effect(() => {
		void app.restarts;
		typedTemperature = undefined;
	});
	const gridWarning = $derived(
		app.session.measurements.at(-1)?.source
			? ''
			: temperatureWarning(app.session, app.session.settings.measureTemperature)
	);
	const importMesh = () =>
		app.run(async (context) => {
			await importKlipperMesh(context, temperature!);
			typedTemperature = undefined;
		});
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
			not measured or planned. Set “Heat bed to” and “Soak” to your printing temperature and use
			them every time: heights taken hot and cold cannot be compared. The app restarts, heats, homes
			and levels as needed, after asking. The bed stays hot after measuring, so that the next
			measurement can skip the soak; the lifted sheet cools meanwhile, so put it back a few minutes
			before measuring.
		{:else}
			With the build plate on and nothing on the bed, probe a mesh over the full bed with your
			printer. Check the values under Printer &amp; bed first: the mesh is in printer coordinates.
			Areas outside the mesh are not planned. Heights taken hot and cold cannot be compared, so say
			how hot the bed was.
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
				primary
				why={app.blockers.grid}
				hint="Restarts, heats, homes and levels as needed, then probes every grid point and records the heights"
				onclick={() => start(measureGrid, `probe ${app.gridPoints} points`)}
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
					hint="Seconds to wait after heating, so the plate settles before probing"
				/>
			</div>
			{#if app.session.settings.measureTemperature === 0}
				<div id="coldHint" class="muted">
					Heating is off. Set “Heat bed to” to your printing temperature and add a soak, and probe
					the same way every time.
				</div>
			{/if}
			<div class="warn" role="status">
				{gridWarning && `Heat bed to: ${gridWarning}`}
			</div>
			{#if app.status.bedMesh}
				<CommandButton
					id="bMeshProbe"
					why={app.blockers.meshProbe}
					hint="Prepares the printer the same way, runs BED_MESH_CALIBRATE and records that mesh. Nothing is saved to the printer config"
					onclick={() => start(probeKlipperMesh, 'run BED_MESH_CALIBRATE')}
					caption="Probe Klipper’s bed mesh"
				/>
			{/if}
		</CommandGroup>
		<!-- Open while there is no printer, when this is the only way in. -->
		<details class="sub" id="ownMesh" open={app.connection === 'disconnected'}>
			<summary title="Record a mesh that has been probed already; nothing is heated or moved">
				Use a mesh you already have<span class="sum">paste, file or Klipper’s</span>
			</summary>
			<CommandGroup others={meshFile}>
				{#if !app.blockers.mesh}
					<ProbedTemperature
						id="klipperTemp"
						value={temperature}
						oninput={(value) => (typedTemperature = value)}
					/>
				{/if}
				<CommandButton
					id="bMesh"
					why={app.blockers.mesh || temperatureBlocker(temperature)}
					hint="Records the mesh Klipper already has as a measurement, without probing"
					onclick={() => mayReplace() && importMesh()}
					caption="Use Klipper's current bed mesh"
				/>
				<InfoTip label="About mesh import">
					“Probe Klipper’s bed mesh” runs <code>BED_MESH_CALIBRATE</code> with your printer’s mesh
					settings and records the result; it is offered when the config has
					<code>[bed_mesh]</code>. “Use Klipper’s current bed mesh” probes nothing: heat and soak
					before probing that mesh yourself, and enter the temperature it had. For before/after
					fitting, use the same way both times.
				</InfoTip>
				{#key app.restarts}<MeshInput />{/key}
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
