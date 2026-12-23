<!--
	@component Step 3, optional: line scan before and after sticking the first strip. No props.
-->
<script lang="ts">
	import { measureLineAfter, measureLineBefore } from '../../application/calibrate-line.ts';
	import { lineScanPoints } from '../../domain/sampling.ts';
	import { lineScanOpen, lineStripNumber } from '../../domain/session/state.ts';
	import { rejectionNote } from '../view-model/reports.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import CommandGroup from './CommandGroup.svelte';
	import StepCard from './StepCard.svelte';

	const { app } = useUi();
	const { printerControl } = app.capabilities;
	const number = $derived(lineStripNumber(app.session));
	const strip = $derived(number ? `strip ${number}` : 'the strip');
	const lineInfo = $derived.by(() => {
		const { lineScan, planned } = app.session;
		if (lineScan) return lineScan.after ? '' : '"Before" line measured.';
		if (!planned[0]) return '';
		const points = lineScanPoints(planned[0], app.reach).length;
		return `The line will scan across strip ${planned[0].number} (${points} points, about 2 min each way).`;
	});
</script>

<StepCard step={3} title="Calibrate with a line scan (optional)" infoLabel="About the line scan">
	{#snippet info()}
		You can skip this: measuring the whole bed again after the first strips is more reliable. A line
		scan probes one line across the next strip before and after you stick it down. It gives an early
		check of the tape figures from one strip, but a single line is easily misled by probe noise, so
		only use it with a steady probe.
	{/snippet}
	{#if printerControl}
		<CommandGroup>
			<CommandButton
				id="bLineBefore"
				why={app.blockers.lineBefore}
				hint="Probes a line across {strip} before you stick it on"
				onclick={() => app.measure(measureLineBefore)}
				caption="1. Measure before"
			/>
			<CommandButton
				id="bLineAfter"
				primary={lineScanOpen(app.session)}
				why={app.blockers.lineAfter}
				hint="Probes the same line again to see how much the tape raised it"
				onclick={() => app.measure(measureLineAfter)}
				caption="2. Stick {strip}, then measure after"
			/>
		</CommandGroup>
		<div id="lineInfo" title="Line-scan progress">
			{#if app.session.lineScan?.after}
				{#if rejectionNote(app.session) && app.session.rounds.at(-1)?.kind === 'line'}
					<span class="warn">Line measured but not used: see step 2.</span>
				{:else}
					<span class="ok">Line measured. See the line plot under the bed map.</span>
				{/if}
			{:else}
				{lineInfo}
			{/if}
		</div>
	{:else}
		<div class="muted">
			The line scan needs a connected printer, so skip this step. The plan uses your starting
			guesses, refined by the new mesh you paste after taping.
		</div>
	{/if}
</StepCard>
