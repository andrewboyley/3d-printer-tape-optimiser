<!--
	@component Export, import and reset of the saved session. No props.
-->
<script lang="ts">
	import { exportSession, importSession, resetSession } from '../../application/session-files.ts';
	import { resetQuestion, sessionSummary } from '../view-model/summaries.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';

	const { app, map, screws } = useUi();
	let file: HTMLInputElement;

	function download() {
		const link = document.createElement('a');
		const blob = new Blob([app.call(exportSession)], { type: 'application/json' });
		link.href = URL.createObjectURL(blob);
		link.download = `tape-session-${new Date().toISOString().slice(0, 16)}.json`;
		link.click();
		URL.revokeObjectURL(link.href);
	}

	function discardViewState() {
		map.clear();
		app.restarts++;
		screws.customThread = false;
		screws.reload();
	}

	async function load() {
		const chosen = file.files?.[0];
		if (chosen)
			await app.run(
				async (context) => {
					importSession(context, await chosen.text());
					discardViewState();
				},
				{ doing: 'Reading the file…' }
			);
		file.value = '';
	}

	function reset() {
		if (!confirm(resetQuestion(app.session))) return;
		void app.run((context) => {
			resetSession(context);
			discardViewState();
		});
	}
</script>

<section class="card">
	<details>
		<summary title="Save, load or delete the measurements, pieces and settings">
			Session<span class="sum" id="sumSession">{sessionSummary(app.session)}</span>
		</summary>
		<p class="muted">Saved automatically in this browser.</p>
		<button id="bExport" title="Downloads the whole session as a JSON file" onclick={download}>
			Export session
		</button>
		<CommandButton
			id="bImport"
			why={app.blockers.session}
			hint="Replaces this session with one from an exported JSON file"
			onclick={() => file.click()}
		>
			Import session…
		</CommandButton>
		<input type="file" id="fImport" accept=".json" hidden bind:this={file} onchange={load} />
		<CommandButton
			id="bReset"
			why={app.blockers.session}
			hint="Deletes all settings too; to keep them use Start over by the bed map. Asks first"
			onclick={reset}
		>
			Reset everything…
		</CommandButton>
	</details>
</section>
