<!--
	@component Ruler check of the plate edges: move the nozzle, enter two distances, apply. The hosted build
	says where to jog the nozzle instead. No props.
-->
<script lang="ts">
	import { applyEdgeCheck, moveToEdgeCheck } from '../../application/machine-actions.ts';
	import { EDGE_CHECK_POINT } from '../../domain/geometry.ts';
	import { HOSTED } from '../hosted.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import WhyLine from './WhyLine.svelte';

	const { app } = useUi();
	let left = $state<number | null>(null);
	let front = $state<number | null>(null);
	const why = $derived(app.busy ? 'busy' : left && front ? '' : 'enter both distances');
	const apply = () => app.run((context) => applyEdgeCheck(context, left ?? 0, front ?? 0));
</script>

<h3>Edge check</h3>
{#if HOSTED}
	<div class="muted">
		In Mainsail or Fluidd, home and jog the nozzle to X {EDGE_CHECK_POINT[0] +
			app.session.settings.originX}, Y {EDGE_CHECK_POINT[1] + app.session.settings.originY}, just
		above the plate. Then measure from it to the edges.
	</div>
{:else}
	<CommandButton id="bEdgeGo" why={app.blockers.edgeGo} onclick={() => app.run(moveToEdgeCheck)}>
		Move nozzle to bed (60, 60)
	</CommandButton><br />
{/if}
<label>
	Nozzle → left edge (mm) <input type="number" id="edgeL" step="0.5" bind:value={left} />
</label>
<label>
	Nozzle → front edge (mm) <input type="number" id="edgeF" step="0.5" bind:value={front} />
</label>
<CommandButton id="bEdgeApply" {why} onclick={apply}>Apply</CommandButton>
<WhyLine
	commands={[
		['bEdgeGo', 'Move nozzle to bed (60, 60)', HOSTED ? '' : app.blockers.edgeGo],
		['bEdgeApply', 'Apply', why]
	]}
/>
