<!--
	@component Collapsible log that follows new lines and opens itself on errors. No props.
-->
<script lang="ts">
	import { useUi } from '../state/ui.ts';

	const { app } = useUi();
	let box: HTMLDivElement;

	$effect(() => {
		if (app.log.lines.length && app.log.open) box.scrollTop = box.scrollHeight;
	});
</script>

<section class="card">
	<details id="logBox" bind:open={app.log.open}>
		<summary title="Messages from the app and the printer">Log</summary>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div id="log" role="log" tabindex="0" title="Newest messages are at the bottom" bind:this={box}>
			{app.log.lines.join('\n')}
		</div>
	</details>
</section>
