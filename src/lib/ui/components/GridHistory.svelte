<!--
	@component Table of the measurements taken so far. No props.
-->
<script lang="ts">
	import { measurementRows } from '../view-model/reports.ts';
	import { useUi } from '../state/ui.ts';

	const { app } = useUi();
	const rows = $derived(measurementRows(app.session));
</script>

<div id="gridHist" class="scroll">
	{#if rows.length}
		<table>
			<thead>
				<tr>
					<th>#</th><th>time</th><th>bed °C</th><th>RMS mm</th><th>peak-to-peak mm</th><th>
						Δ vs previous (RMS mm)
					</th>
				</tr>
			</thead>
			<tbody>
				{#each rows as row, i (i)}
					<tr>
						<td>{i + 1}</td><td>{new Date(row.takenAt).toLocaleTimeString()}</td><td>
							{row.bedTemperature}
						</td><td>{row.rms}</td><td>{row.peakToValley}</td><td>{row.change}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>
