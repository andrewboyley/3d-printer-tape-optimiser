<!--
	@component Step 4: measured against modelled rise per fit round. No props.
-->
<script lang="ts">
	import { fitRows } from '../view-model/reports.ts';
	import { STRIPS_BEFORE_REMEASURE } from '../view-model/steps.ts';
	import { useUi } from '../state/ui.ts';
	import StepCard from './StepCard.svelte';

	const { app } = useUi();
	const { printerControl } = app.capabilities;
	const rows = $derived(fitRows(app.session));
</script>

<StepCard step={4} title="Verify" infoLabel="About verifying">
	{#snippet info()}
		{printerControl
			? 'Measure again the same way as before (step 1): the same grid, or a mesh of the same points.'
			: 'Probe a mesh with the same settings and paste it (step 1).'}
		The difference from the previous measurement is used to fit the tape model, then the plan is recomputed
		from the new measurement. A change the marked tape does not explain is not used. Do this after the
		first
		{STRIPS_BEFORE_REMEASURE} strips too: a wrong first guess is corrected before you use more tape.
	{/snippet}
	<div id="fitInfo" class="scroll">
		{#if rows.length}
			<table>
				<thead>
					<tr>
						<th
							title="One before/after comparison; “not used” rounds did not change the tape model"
						>
							round
						</th>
						<th title="What was compared: grids, meshes, or one line probed by an older version">
							kind
						</th>
						<th title="Numbers of the strips added in this round">pieces</th>
						<th title="Largest height difference the tape caused, as measured (plane removed), mm">
							measured max rise mm
						</th>
						<th title="The same figure as the fitted tape model predicts it, mm">
							model max rise mm
						</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row, i (i)}
						<tr>
							<td>{i + 1}{row.used ? '' : ' (not used)'}</td><td>{row.kind}</td><td>
								{row.pieces}
							</td><td>
								{row.measuredRise}
							</td><td>{row.modelRise}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<span class="muted" title="A round appears once you measure again after placing tape">
				No verification rounds yet.
			</span>
		{/if}
	</div>
</StepCard>
