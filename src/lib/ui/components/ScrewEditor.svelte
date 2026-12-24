<!--
	@component The levelling screws: table, add, read from Klipper, thread and direction. No props.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { importScrews } from '../../application/read-printer-config.ts';
	import { updateSettings } from '../../application/session-files.ts';
	import { THREAD_PITCHES } from '../../domain/screws.ts';
	import { threadName } from '../view-model/summaries.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import CommandGroup from './CommandGroup.svelte';
	import InfoTip from './InfoTip.svelte';
	import NumberSetting from './NumberSetting.svelte';
	import ScrewRow from './ScrewRow.svelte';

	const { app, screws } = useUi();
	const { printerControl } = app.capabilities;
	const THREADS = ['M3', 'M4', 'M5'];
	const THREAD_HINT = 'Size of the screw thread, used to turn a height change into degrees of turn';
	const CLOCKWISE_HINT = 'What turning a screw clockwise, seen from above, does to the bed there';
	const settings = $derived(app.session.settings);
	const usual = $derived(threadName(settings.threadPitch));
	const custom = $derived(screws.customThread || !usual);

	async function add() {
		screws.add();
		await tick();
		document
			.querySelector<HTMLInputElement>(`input[data-i="${screws.rows.length - 1}"][data-f="x"]`)
			?.focus();
	}

	const read = () =>
		app.run(
			async (context) => {
				await importScrews(context);
				screws.customThread = false;
				screws.reload();
			},
			{ doing: 'Reading the screws from the printer…' }
		);

	function chooseThread(value: string) {
		screws.customThread = value === 'custom';
		if (!screws.customThread)
			void app.run((context) => updateSettings(context, { threadPitch: Number(value) }));
	}
</script>

<h3>
	Levelling screws
	<InfoTip label="About screws">
		Positions in bed mm, from the LEFT and FRONT edges. Any number of screws, anywhere; three or
		more are needed for turn advice. Once the bed is measured, ★ marks the screw to leave alone,
		chosen so that turning the others takes the least work. Drag a marker on the map to move a
		screw.
		{#if printerControl}
			<br />"Read from Klipper" uses <code>[screws_tilt_adjust]</code> or <code>[bed_screws]</code>.
			<b>screws_tilt_adjust positions are where the probe can reach</b>, which may be a few mm short
			of the real screw, so check them with a ruler.
		{/if}
	</InfoTip>
</h3>
<div class="scroll">
	<table id="screwTable">
		<thead>
			<tr>
				<th title="Number of the screw on the map">#</th>
				<th title="Your name for the screw, used in the screw tweak">Name</th>
				<th title="Distance from the bed's left edge, mm">X mm</th>
				<th title="Distance from the bed's front edge, mm">Y mm</th>
				<th></th>
			</tr>
		</thead>
		<tbody>
			{#each screws.rows as row, index (row)}
				<ScrewRow {index} />
			{:else}
				<tr><td colspan="5" class="muted">No screws yet.</td></tr>
			{/each}
		</tbody>
	</table>
</div>
<div id="screwNote" class="err" aria-live="polite">
	{screws.unsaved ? 'Screws are not saved until names and numbers are fixed.' : ''}
</div>
<button id="bScrewAdd" title="Adds an empty row to type a screw's position into" onclick={add}>
	Add screw
</button>
<button
	id="bScrewMap"
	aria-pressed={screws.adding}
	title="While on, clicking the bed map adds a screw there"
	onclick={() => (screws.adding = !screws.adding)}
>
	Add on map
</button>
{#if printerControl}
	<CommandGroup>
		<CommandButton
			id="bScrewsKlipper"
			why={app.blockers.readScrews}
			hint="Replaces the screws with those in the printer's Klipper config"
			onclick={read}
			caption="Read from Klipper"
		/>
	</CommandGroup>
{/if}
<div>
	<label title={THREAD_HINT}>
		Thread
		<select
			id="thread"
			title={THREAD_HINT}
			value={custom ? 'custom' : String(settings.threadPitch)}
			onchange={(event) => chooseThread(event.currentTarget.value)}
		>
			{#each THREADS as name (name)}
				<option value={String(THREAD_PITCHES[name])}>{name} ({THREAD_PITCHES[name]} mm)</option>
			{/each}
			<option value="custom">Custom</option>
		</select>
	</label>
	<span id="pitchLabel" hidden={!custom}>
		<NumberSetting
			id="s_pitch"
			setting="threadPitch"
			label="Pitch (mm per turn)"
			step={0.05}
			hint="How far the screw travels in one full turn, mm"
		/>
	</span>
	<label title={CLOCKWISE_HINT}>
		Clockwise (from above)
		<select
			id="cwDir"
			title={CLOCKWISE_HINT}
			value={settings.clockwiseRaises ? '1' : '0'}
			onchange={(event) => {
				const clockwiseRaises = event.currentTarget.value === '1';
				void app.run((context) => updateSettings(context, { clockwiseRaises }));
			}}
		>
			<option value="1">raises the bed</option>
			<option value="0">lowers the bed</option>
		</select>
	</label>
</div>
