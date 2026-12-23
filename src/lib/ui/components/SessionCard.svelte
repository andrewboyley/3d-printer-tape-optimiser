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
		const blob = new Blob([exportSession(app.live)], { type: 'application/json' });
		link.href = URL.createObjectURL(blob);
		link.download = `tape-session-${new Date().toISOString().slice(0, 16)}.json`;
		link.click();
		URL.revokeObjectURL(link.href);
	}

	function discardViewState() {
		map.select(null);
		screws.customThread = false;
		screws.reload();
	}

	async function load() {
		const chosen = file.files?.[0];
		if (chosen)
			await app.run(async (context) => {
				importSession(context, await chosen.text());
				discardViewState();
			});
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
		<summary>Session<span class="sum" id="sumSession">{sessionSummary(app.session)}</span></summary>
		<p class="muted">Saved automatically in this browser.</p>
		<button id="bExport" onclick={download}>Export session</button>
		<CommandButton id="bImport" why={app.blockers.session} onclick={() => file.click()}>
			Import session…
		</CommandButton>
		<input type="file" id="fImport" accept=".json" hidden bind:this={file} onchange={load} />
		<CommandButton id="bReset" why={app.blockers.session} onclick={reset}>
			Reset session…
		</CommandButton>
	</details>
</section>
