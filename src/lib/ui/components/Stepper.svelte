<!--
	@component Previous / next buttons through the strips.
	No props; uses the shared map selection.
-->
<script lang="ts">
	import { stepperText } from '../view-model/strips.ts';
	import { useUi } from '../state/ui.ts';

	const { app, map } = useUi();
	const selected = $derived(map.selected);
</script>

<div id="stepper" hidden={!app.groups.all.length && app.plan.state !== 'making'}>
	<button
		id="bPrev"
		aria-label="Previous strip"
		title="Select the previous strip (←)"
		onclick={() => map.step(-1)}
	>
		◀
	</button>
	<span id="stepTxt" aria-live="polite" title="The strip selected on the map">
		{app.groups.all.length ? stepperText(app.groups, selected) : 'Planning…'}
	</span>
	<button
		id="bNext"
		aria-label="Next strip"
		title="Select the next strip (→)"
		onclick={() => map.step(1)}
	>
		▶
	</button>
	<span class="muted">{map.tape ? 'click a strip · arrow keys' : 'arrow keys'}</span>
</div>
