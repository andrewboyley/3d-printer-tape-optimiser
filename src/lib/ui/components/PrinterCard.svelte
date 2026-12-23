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
	import WhyLine from './WhyLine.svelte';

	const { app } = useUi();
	const summary = $derived(printerSummary(app.connection, app.status));
	const home = () => {
		if (confirm('Bed clear and nothing under the nozzle?')) void app.run(homeAll);
	};
</script>

<section class="card">
	<h2>Printer</h2>
	<div
		id="status"
		class="muted"
		title="Klipper's idle timer state and the toolhead position (X, Y, Z)"
	>
		{summary.detail}
	</div>
	<CommandButton
		id="bHome"
		why={app.blockers.home}
		hint="Moves all axes to their endstops; check the bed is clear first"
		onclick={home}
	>
		Home all (G28)
	</CommandButton>
	<CommandButton
		id="bPark"
		why={app.blockers.park}
		hint="Moves the toolhead to the back so you can reach the plate"
		onclick={() => app.run(parkForTaping)}
	>
		Park for taping
	</CommandButton>
	<CommandButton
		id="bIdleLong"
		why={app.blockers.idleLong}
		hint="Delays the idle timeout to 1 hour, so homing is not lost while you tape"
		onclick={() => app.run(keepMotorsOn)}
	>
		Keep motors on 1 h
	</CommandButton>
	<CommandButton
		id="bIdleEnd"
		why={app.blockers.idleEnd}
		hint="Turns the bed heater off and sets the idle timeout back to 10 minutes"
		onclick={() => app.run(endTapingSession)}
	>
		End session (idle 10 min, bed off)
	</CommandButton>
	<WhyLine
		commands={[
			['bHome', 'Home all (G28)', app.blockers.home],
			['bPark', 'Park for taping', app.blockers.park],
			['bIdleLong', 'Keep motors on 1 h', app.blockers.idleLong],
			['bIdleEnd', 'End session (idle 10 min, bed off)', app.blockers.idleEnd]
		]}
	/>
</section>
