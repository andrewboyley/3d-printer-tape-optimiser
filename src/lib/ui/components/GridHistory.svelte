<!--
	@component Table of the measurements taken so far. No props.
-->
<script lang="ts">
	import { measurementRows } from '../view-model/reports.ts';
	import { useUi } from '../state/ui.ts';
	import { TERMS } from '../hints.ts';
	import InfoTip from './InfoTip.svelte';

	const { app } = useUi();
	const rows = $derived(measurementRows(app.session));
</script>

<div id="gridHist" class="scroll">
	{#if rows.length}
		<table>
			<thead>
				<tr>
					<th title="Measurement number, oldest first">#</th>
					<th title="Time of day it was taken">time</th>
					<th title="Bed temperature while measuring, or off">bed °C</th>
					<th><InfoTip term="RMS" text={TERMS.rms} /> mm</th>
					<th><InfoTip term="peak-to-peak" text={TERMS.peakToPeak} /> mm</th>
					<th>
						<InfoTip
							term="Δ vs previous"
							text="RMS of how the heights changed since the previous measurement of the same points, plane removed; blank if the points differ."
						/> (RMS mm)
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
