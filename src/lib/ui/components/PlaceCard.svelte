<!--
	@component Step 3: the strips to place, in order, and those already placed. No props.
-->
<script lang="ts">
	import { STRIPS_BEFORE_REMEASURE } from '../view-model/steps.ts';
	import { printerSummary } from '../view-model/printer-summary.ts';
	import { useUi } from '../state/ui.ts';
	import PieceCard from './PieceCard.svelte';
	import StepCard from './StepCard.svelte';
	import UnmarkAllButton from './UnmarkAllButton.svelte';

	const { app } = useUi();
	const { printerControl } = app.capabilities;
	const warning = $derived(printerSummary(app.connection, app.status).heatWarning);
</script>

<StepCard step={3} title="Place tape" infoLabel="How to place tape">
	{#snippet info()}
		{printerControl ? 'Park first.' : ''} Tape goes under the printing surface: with a removable sheet,
		lift it off and tape the base it sits on; otherwise tape under the plate. Smooth, no bubbles, edges
		butted, not overlapped. Measure with a ruler from the bed's LEFT and FRONT edges. Put the sheet back
		the same way round. Until the tape has been measured, stick {STRIPS_BEFORE_REMEASURE} strips, measure
		again, then follow the new plan.
	{/snippet}
	<div id="heatWarn" aria-live="polite">
		{#if warning}<span class="warn">{warning}</span>{/if}
	</div>
	<div class="muted">
		Positions are the strip's left and front sides, measured from the bed's LEFT and FRONT edges.
	</div>
	{#if app.tracker.measureNow}
		<div class="next">Next: {app.tracker.next}</div>
	{/if}
	<details class="sub" open>
		<summary title="Planned pieces: stick them on from the top down">
			To place, in order<span class="sum">{app.groups.planned.length} strip(s)</span>
		</summary>
		{#if app.groups.planned.length}
			<div class="muted">Stuck one on? Press “Mark placed” by the bed map.</div>
		{/if}
		<div id="plannedList">
			{#each app.groups.planned as group (group.items[0].id)}
				<PieceCard {group} />
			{:else}
				<span class="muted">{app.plan.state === 'making' ? 'Planning…' : 'Nothing planned.'}</span>
			{/each}
		</div>
	</details>
	<details class="sub" open>
		<summary title="Pieces you have marked as stuck on (✓ and their number)">
			Placed<span class="sum">{app.groups.placed.length} strip(s)</span>
		</summary>
		<UnmarkAllButton id="bUnmarkAll" />
		<div id="placedList">
			{#each app.groups.all.filter((strip) => strip.placed) as group (group.items[0].id)}
				<PieceCard {group} />
			{:else}
				<span class="muted">None yet.</span>
			{/each}
		</div>
	</details>
</StepCard>
