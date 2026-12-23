<!--
	@component Step 5: measured against modelled rise per fit round. No props.
-->
<script lang="ts">
	import { fitRows } from '../view-model/reports.ts';
	import { HOSTED } from '../hosted.ts';
	import { useUi } from '../state/ui.ts';
	import StepCard from './StepCard.svelte';

	const { app } = useUi();
	const rows = $derived(fitRows(app.session));
</script>

<StepCard step={5} title="Verify" infoLabel="About verifying">
	{#snippet info()}
		{HOSTED
			? 'Probe a mesh with the same settings and upload it (step 1).'
			: 'Re-measure the same grid (step 1).'}
		The difference from the previous grid is used to fit the tape model, then the plan is recomputed from
		the new measurement.
	{/snippet}
	<div id="fitInfo" class="scroll">
		{#if rows.length}
			<table>
				<thead>
					<tr>
						<th>round</th><th>kind</th><th>pieces</th><th>measured max rise mm</th><th>
							model max rise mm
						</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row, i (i)}
						<tr>
							<td>{i + 1}</td><td>{row.kind}</td><td>{row.pieces}</td><td>
								{row.measuredRise}
							</td><td>{row.modelRise}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<span class="muted">No verification rounds yet.</span>
		{/if}
	</div>
</StepCard>
