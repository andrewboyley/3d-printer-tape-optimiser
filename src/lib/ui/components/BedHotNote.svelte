<!--
	@component Says that the bed heater was left on, with a button to switch it off. Shows nothing while
	it is off or a command is running. Props: `id` of the button.
-->
<script lang="ts">
	import { bedOff } from '../../application/machine-actions.ts';
	import { useUi } from '../state/ui.ts';

	let { id }: { id: string } = $props();
	const { app } = useUi();
	// Only while the printer would take the command: connected, ready, idle and not printing.
	const target = $derived(!app.blockers.idleEnd && app.status.bedTarget);
</script>

{#if target}
	<div class="warn bed-hot">
		Bed is still at {target} °C{app.preparation.heat === 'soaked'
			? ', so the next measurement can skip the soak'
			: ''}. Careful, it’s hot.
		<button
			{id}
			title="Switches the bed heater off"
			onclick={() => app.run(bedOff, { doing: 'Waiting for the printer…' })}
		>
			Bed off
		</button>
	</div>
{/if}
