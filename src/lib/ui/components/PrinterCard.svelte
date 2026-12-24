<!--
	@component Printer status and the motion and idle timer commands. No props.
-->
<script lang="ts">
	import {
		endTapingSession,
		homeAll,
		keepMotorsOn,
		parkForTaping
	} from '../../application/machine-actions.ts';
	import { printerSummary } from '../view-model/printer-summary.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import CommandGroup from './CommandGroup.svelte';

	const { app } = useUi();
	const summary = $derived(printerSummary(app.connection, app.status));
	const home = () => {
		if (confirm('Bed clear and nothing under the nozzle?'))
			return app.run(homeAll, { doing: 'Homing…' });
	};
</script>

<section class="card">
	<details open>
		<summary title="Show or hide the printer controls"><h2>Printer</h2></summary>
		<div
			id="status"
			class="muted"
			title="Klipper's idle timer state and the toolhead position (X, Y, Z)"
		>
			{summary.detail}
		</div>
		<CommandGroup>
			<CommandButton
				id="bHome"
				why={app.blockers.home}
				hint="Moves all axes to their endstops; check the bed is clear first"
				onclick={home}
				caption="Home all (G28)"
			/>
			<CommandButton
				id="bPark"
				why={app.blockers.park}
				hint="Moves the toolhead to the back so you can reach the plate"
				onclick={() => app.run(parkForTaping, { doing: 'Parking…' })}
				caption="Park for taping"
			/>
			<CommandButton
				id="bIdleLong"
				why={app.blockers.idleLong}
				hint="Delays the idle timeout to 1 hour, so homing is not lost while you tape"
				onclick={() => app.run(keepMotorsOn, { doing: 'Waiting for the printer…' })}
				caption="Keep motors on 1 h"
			/>
			<CommandButton
				id="bIdleEnd"
				why={app.blockers.idleEnd}
				hint="Turns the bed heater off and sets the idle timeout back to 10 minutes"
				onclick={() => app.run(endTapingSession, { doing: 'Ending the session…' })}
				caption="End session (idle 10 min, bed off)"
			/>
		</CommandGroup>
	</details>
</section>
