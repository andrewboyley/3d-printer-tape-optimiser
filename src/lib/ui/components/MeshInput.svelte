<!--
	@component Paste or open a bed mesh of any supported firmware, see what was recognised, and add
	whatever the text does not say (area, row order) before recording it. No props.
-->
<script lang="ts">
	import { importMeshText } from '../../application/import-mesh-text.ts';
	import { parseMeshText, type ParsedMesh } from '../../domain/mesh-text.ts';
	import { HOSTED } from '../hosted.ts';
	import { useUi } from '../state/ui.ts';
	import { areaOf, detectedText } from '../view-model/mesh-input.ts';
	import CommandButton from './CommandButton.svelte';
	import InfoTip from './InfoTip.svelte';

	const { app } = useUi();
	const FIELDS = ['Min X', 'Min Y', 'Max X', 'Max Y'];

	let text = $state('');
	let fileName = $state<string>();
	let frontRowFirst = $state<boolean>();
	let typed = $state<Record<number, number | null>>({});
	let file: HTMLInputElement;

	const detected = $derived.by((): { mesh?: ParsedMesh; error?: string } => {
		if (!text.trim()) return {};
		try {
			return { mesh: parseMeshText(text) };
		} catch (error) {
			return { error: (error as Error).message };
		}
	});
	const needsArea = $derived(!!detected.mesh && !detected.mesh.meshMin);
	const defaults = $derived(detected.mesh ? areaOf(detected.mesh, app.session) : []);
	const area = $derived(FIELDS.map((_, i) => (i in typed ? typed[i] : defaults[i])));
	const why = $derived.by(() => {
		if (app.blockers.meshFile) return app.blockers.meshFile;
		if (!detected.mesh) return detected.error ? 'the text is not readable' : 'paste a mesh first';
		if (detected.mesh.rowOrderUnknown && frontRowFirst === undefined)
			return 'say which row is the front';
		return '';
	});

	function changed() {
		fileName = undefined;
		frontRowFirst = undefined;
		typed = {};
	}

	async function openFile() {
		const chosen = file.files?.[0];
		file.value = '';
		if (!chosen) return;
		const content = await chosen.text();
		changed();
		text = content;
		fileName = chosen.name;
	}

	function read() {
		const [x0, y0, x1, y1] = area.map((value) => value ?? NaN);
		return app.run((context) => {
			importMeshText(context, text, {
				meshMin: [x0, y0],
				meshMax: [x1, y1],
				frontRowFirst,
				source: fileName
			});
			text = '';
			changed();
		});
	}
</script>

<div class="meshInput">
	<label for="meshText">Paste your bed mesh</label>
	<InfoTip label="About bed meshes">
		No connection needed. Probe with nothing on the bed, then copy the whole answer:
		<ul>
			<li>
				<b>Klipper</b>: <code>BED_MESH_OUTPUT</code> in the console, or <code>printer.cfg</code>
				after <code>SAVE_CONFIG</code>, or the JSON from
				<code>/printer/objects/query?bed_mesh</code>.
			</li>
			<li>
				<b>Marlin</b>: <code>G29 T</code> or <code>M420 V</code> in a terminal (OctoPrint, Pronterface).
			</li>
			<li><b>Prusa</b>: <code>G80</code>, then <code>G81</code>.</li>
			<li>
				<b>RepRapFirmware</b>: <code>heightmap.csv</code> from Duet Web Control, System files.
			</li>
			<li>Or a plain grid of heights in mm, one row per line.</li>
		</ul>
	</InfoTip>
	<textarea
		id="meshText"
		rows={HOSTED ? 9 : 4}
		wrap="off"
		spellcheck="false"
		placeholder="Klipper, Marlin, Prusa or RepRapFirmware mesh, or a grid of numbers"
		title="Paste the printer's mesh output here; nothing is sent anywhere"
		aria-describedby="meshDetected"
		aria-invalid={!!detected.error}
		bind:value={text}
		oninput={changed}></textarea>
	<div id="meshDetected" role="status" class={detected.error ? 'warn' : 'ok'}>
		{detected.error ?? (detected.mesh ? detectedText(detected.mesh) : '')}
	</div>
	{#if needsArea}
		<fieldset>
			<legend>Where are the first and last points? (printer coordinates, mm)</legend>
			{#each FIELDS as name, i (name)}
				<label title="{name} of the probed area, as in the printer's mesh settings">
					{name}
					<input
						type="number"
						id="mesh{name.replace(' ', '')}"
						step="any"
						value={area[i]}
						oninput={(event) => {
							const { value } = event.currentTarget;
							typed[i] = value === '' ? null : Number(value);
						}}
					/>
				</label>
			{/each}
			<div class="muted">The text does not say. Check these against your mesh settings.</div>
		</fieldset>
	{/if}
	{#if detected.mesh?.rowOrderUnknown}
		<fieldset>
			<legend>The first row of the grid is the</legend>
			{#each [[true, 'front of the bed'], [false, 'back of the bed']] as const as [value, name] (name)}
				<label>
					<input type="radio" name="meshRows" {value} bind:group={frontRowFirst} />
					{name}
				</label>
			{/each}
		</fieldset>
	{/if}
	<CommandButton id="bMeshRead" {why} onclick={read}>Read mesh</CommandButton>
	<span class="muted">or</span>
	<button
		id="bMeshFile"
		type="button"
		disabled={!!app.blockers.meshFile}
		title="Load printer.cfg, JSON, heightmap.csv or saved terminal output into the box above"
		onclick={() => file.click()}
	>
		open a file…
	</button>
	<input
		type="file"
		id="fMeshFile"
		accept=".cfg,.json,.csv,.txt,.log"
		hidden
		bind:this={file}
		onchange={openFile}
	/>
</div>

<style>
	.meshInput {
		margin: 8px 0;
	}
	label[for='meshText'] {
		font-weight: bold;
		margin-right: 4px;
	}
	textarea {
		display: block;
		box-sizing: border-box;
		width: 100%;
		padding: 6px;
		border: 1px solid #999;
		border-radius: 4px;
		font:
			12px/1.4 ui-monospace,
			monospace;
		resize: vertical;
	}
	textarea::placeholder {
		white-space: pre-wrap;
	}
	textarea[aria-invalid='true'] {
		border-color: #a40;
	}
	#meshDetected {
		margin: 4px 0;
	}
	#meshDetected:empty {
		margin: 0;
	}
	fieldset {
		border: 1px solid #ddd;
		border-radius: 5px;
		margin: 0 0 6px;
		padding: 4px 8px 6px;
	}
	ul {
		margin: 4px 0 0;
		padding-left: 18px;
	}
</style>
