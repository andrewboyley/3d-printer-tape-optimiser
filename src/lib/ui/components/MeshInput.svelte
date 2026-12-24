<!--
	@component Paste or open a bed mesh of any supported firmware, see what was recognised, and add
	whatever the text does not say (area, row order) before recording it. No props.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import {
		importMesh,
		missingAnswers,
		previewMesh,
		type MeshAnswers,
		type MeshPreview
	} from '../../application/import-mesh-text.ts';
	import { exampleMeshText, isExampleMesh } from '../../domain/example-mesh.ts';
	import { switchLosesData } from '../../domain/session/state.ts';
	import { exampleSwitchQuestion } from '../view-model/summaries.ts';
	import type { Outcome } from '../state/app-state.svelte.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import InfoTip from './InfoTip.svelte';
	import ProbedTemperature from './ProbedTemperature.svelte';

	const { app } = useUi();
	let box: HTMLDivElement;
	/** Set while the box holds a mesh just read from the printer, unedited. */
	let fromKlipper = $state(false);
	const FIELDS = ['Min X', 'Min Y', 'Max X', 'Max Y'];

	let text = $state('');
	let fileName = $state<string>();
	let frontRowFirst = $state<boolean>();
	let typed = $state<Record<number, number | null>>({});
	/** `undefined` while untouched, so that the suggestion shows. */
	let typedTemperature = $state<number | null>();
	let file: HTMLInputElement;
	let outcome = $state.raw<Outcome>();

	const read = $derived.by((): { preview?: MeshPreview; error?: string } => {
		if (!text.trim()) return {};
		void app.session; // the default area follows earlier meshes and the bed settings
		try {
			return { preview: app.call((context) => previewMesh(context, text)) };
		} catch (error) {
			return { error: (error as Error).message };
		}
	});
	const defaults = $derived.by(() => {
		const found = read.preview?.defaultArea;
		return found ? [...found.meshMin, ...found.meshMax] : [];
	});
	const area = $derived(FIELDS.map((_, i) => (i in typed ? typed[i] : defaults[i])));
	const temperature = $derived(
		typedTemperature === undefined
			? (read.preview?.defaultBedTemperature ??
					(fromKlipper ? app.status.bedTarget || undefined : undefined))
			: (typedTemperature ?? undefined)
	);
	const answers = $derived.by((): MeshAnswers => {
		const [x0, y0, x1, y1] = area.map((value) => value ?? NaN);
		return {
			meshMin: [x0, y0],
			meshMax: [x1, y1],
			frontRowFirst,
			bedTemperature: temperature,
			source: fileName
		};
	});
	const why = $derived.by(() => {
		if (app.blockers.meshFile) return app.blockers.meshFile;
		if (!read.preview) return read.error ? 'the text is not readable' : 'paste a mesh first';
		return missingAnswers(read.preview, answers);
	});

	function changed() {
		fileName = undefined;
		frontRowFirst = undefined;
		typed = {};
		typedTemperature = undefined;
		outcome = undefined;
		fromKlipper = false;
	}

	/** Puts Klipper's mesh into the box and shows what there is left to do. */
	export async function load(mesh: string) {
		changed();
		text = mesh;
		fromKlipper = true;
		await tick();
		box.scrollIntoView();
		const ask = box.querySelector<HTMLInputElement>('#meshTemp');
		const next = ask && !ask.value ? ask : box.querySelector<HTMLButtonElement>('#bMeshRead');
		next?.focus({ preventScroll: true });
	}

	async function openFile() {
		const chosen = file.files?.[0];
		file.value = '';
		if (!chosen) return;
		await app.run(
			async () => {
				const content = await chosen.text();
				changed();
				text = content;
				fileName = chosen.name;
			},
			{ doing: 'Reading the file…' }
		);
	}

	function tryExample() {
		changed();
		text = exampleMeshText(app.session.settings);
	}

	async function record() {
		const example = isExampleMesh(read.preview!.mesh.matrix.flat());
		if (
			switchLosesData(app.session, example) &&
			!confirm(exampleSwitchQuestion(app.session, example))
		)
			return;
		const result = await app.record((context) => importMesh(context, read.preview!, answers));
		if (!result.failed) {
			text = '';
			changed();
		}
		outcome = result;
	}
</script>

<div class="meshInput" bind:this={box}>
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
		rows={app.capabilities.printerControl ? 4 : 9}
		wrap="off"
		spellcheck="false"
		placeholder="Klipper, Marlin, Prusa or RepRapFirmware mesh, or a grid of numbers"
		title="Paste the printer's mesh output here; nothing is sent anywhere"
		aria-describedby="meshDetected"
		aria-invalid={!!read.error}
		bind:value={text}
		oninput={changed}></textarea>
	<div id="meshDetected" role="status" class={read.error ? 'warn' : 'ok'}>
		{read.error ?? read.preview?.detected ?? ''}
	</div>
	{#if read.preview?.missing.includes('area')}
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
	{#if read.preview?.missing.includes('rowOrder')}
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
	{#if read.preview?.missing.includes('bedTemperature')}
		<ProbedTemperature
			id="meshTemp"
			value={temperature}
			oninput={(value) => (typedTemperature = value)}
		/>
	{/if}
	<CommandButton id="bMeshRead" {why} primary={!app.capabilities.printerControl} onclick={record}>
		Read mesh
	</CommandButton>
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
	<span class="muted">or</span>
	<button
		id="bMeshExample"
		type="button"
		disabled={!!app.blockers.meshFile}
		title="No mesh yet? Puts a made-up one into the box above, so you can try the app"
		onclick={tryExample}
	>
		try an example
	</button>
	<div id="meshOutcome" class={outcome?.failed ? 'warn' : 'ok'} role="status">{outcome?.text}</div>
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
		scroll-margin-top: var(--bar, 56px);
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
			0.75rem/1.4 ui-monospace,
			monospace;
		resize: vertical;
	}
	@media (pointer: coarse) {
		textarea {
			margin-top: 12px;
			font-size: max(16px, 1rem);
		}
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
