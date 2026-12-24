<!--
	@component Ruler check of the plate edges: move the nozzle, enter two distances, apply. The hosted build
	says where to jog the nozzle instead. No props.
-->
<script lang="ts">
	import { applyEdgeCheck, moveToEdgeCheck } from '../../application/machine-actions.ts';
	import { EDGE_CHECK_POINT } from '../../domain/geometry.ts';
	import { preparationQuestion } from '../view-model/confirmations.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import CommandGroup from './CommandGroup.svelte';

	const { app } = useUi();
	const { printerControl } = app.capabilities;
	const LEFT_HINT = "Ruler distance from the nozzle tip to the plate's left edge, mm";
	const FRONT_HINT = "Ruler distance from the nozzle tip to the plate's front edge, mm";
	let left = $state<number | null>(null);
	let front = $state<number | null>(null);
	const why = $derived(app.busy ? 'busy' : left && front ? '' : 'enter both distances');
	const go = () => {
		if (!app.preparation.home) return app.run(moveToEdgeCheck);
		const confirmed = { ...app.preparation, restart: false, heat: 'off' as const, level: '' };
		if (confirm(preparationQuestion(confirmed, 'move the nozzle to bed (60, 60)')))
			void app.measure((context, control) => moveToEdgeCheck(context, { ...control, confirmed }));
	};
	const apply = () => app.run((context) => applyEdgeCheck(context, left ?? 0, front ?? 0));
</script>

<h3>
	<span title="Ruler check that corrects where the printer thinks the plate's edges are">
		Edge check
	</span>
</h3>
<CommandGroup>
	{#if printerControl}
		<CommandButton
			id="bEdgeGo"
			why={app.blockers.edgeGo}
			hint="Moves the nozzle just above bed point (60, 60) so you can measure to the edges, homing first if needed"
			onclick={go}
			caption="Move nozzle to bed (60, 60)"
		/><br />
	{:else}
		<div class="muted">
			In Mainsail or Fluidd, home and jog the nozzle to X {EDGE_CHECK_POINT[0] +
				app.session.settings.originX}, Y {EDGE_CHECK_POINT[1] + app.session.settings.originY}, just
			above the plate. Then measure from it to the edges.
		</div>
	{/if}
	<label title={LEFT_HINT}>
		Nozzle → left edge (mm)
		<input type="number" id="edgeL" step="0.5" title={LEFT_HINT} bind:value={left} />
	</label>
	<label title={FRONT_HINT}>
		Nozzle → front edge (mm)
		<input type="number" id="edgeF" step="0.5" title={FRONT_HINT} bind:value={front} />
	</label>
	<CommandButton
		id="bEdgeApply"
		{why}
		hint="Corrects the printer X and Y of the plate's edges from the two distances"
		onclick={apply}
		caption="Apply"
	/>
</CommandGroup>
