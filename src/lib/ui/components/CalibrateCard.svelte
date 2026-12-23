<!--
	@component Step 3: line scan before and after sticking the first strip. No props.
-->
<script lang="ts">
	import { measureLineAfter, measureLineBefore } from '../../application/calibrate-line.ts';
	import { lineScanPoints } from '../../domain/sampling.ts';
	import { HOSTED } from '../hosted.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import StepCard from './StepCard.svelte';
	import WhyLine from './WhyLine.svelte';

	const { app } = useUi();
	const lineInfo = $derived.by(() => {
		const { lineScan, planned } = app.session;
		if (lineScan) return lineScan.after ? '' : '"Before" line measured.';
		if (!planned[0]) return '';
		const points = lineScanPoints(planned[0], app.reach).length;
		return `The line will scan across piece #1 (${points} points, about 2 min each way).`;
	});
</script>

<StepCard step={3} title="Calibrate with the first piece" infoLabel="About calibration">
	{#snippet info()}
		{HOSTED ? 'With a connected printer, this measures' : 'Recommended once. Measures'} a line (5 mm steps)
		across piece #1 before and after you stick it down, then fits the real tape height and how far the
		build plate spreads it.
	{/snippet}
	{#if HOSTED}
		<div class="muted">
			Line-scan calibration needs a connected printer, so skip this step. The plan uses the default
			tape model, refined by the new mesh you upload after taping.
		</div>
	{:else}
		<CommandButton
			id="bLineBefore"
			why={app.blockers.lineBefore}
			hint="Probes a line across piece #1 before you stick it on"
			onclick={() => app.measure(measureLineBefore)}
		>
			1. Measure before
		</CommandButton>
		<CommandButton
			id="bLineAfter"
			why={app.blockers.lineAfter}
			hint="Probes the same line again to see how much the tape raised it"
			onclick={() => app.measure(measureLineAfter)}
		>
			2. Stick piece #1, then measure after
		</CommandButton>
		<WhyLine
			commands={[
				['bLineBefore', '1. Measure before', app.blockers.lineBefore],
				['bLineAfter', '2. Stick piece #1, then measure after', app.blockers.lineAfter]
			]}
		/>
		<div id="lineInfo" title="Line-scan progress">
			{#if app.session.lineScan?.after}
				<span class="ok">Calibrated. See the line plot under the bed map.</span>
			{:else}
				{lineInfo}
			{/if}
		</div>
	{/if}
</StepCard>
