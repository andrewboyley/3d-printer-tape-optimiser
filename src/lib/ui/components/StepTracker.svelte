<!--
	@component The five steps with their state; a step button scrolls to its card. Narrow screens show
	numbers only. No props.
-->
<script lang="ts">
	import { progressOf, type StepState } from '../view-model/steps.ts';
	import { HOSTED } from '../hosted.ts';
	import { useUi } from '../state/ui.ts';

	const { app } = useUi();
	const STATES: Record<StepState, string> = {
		current: 'do this next',
		done: 'done',
		locked: 'needs an earlier step first',
		todo: 'not done yet'
	};
	const progress = $derived(
		progressOf(app.session, {
			connected: app.connection === 'connected',
			homed: app.status.homedAxes === 'xyz',
			offline: HOSTED
		})
	);
</script>

<nav class="card" aria-label="Progress">
	<ol id="steps">
		{#each progress.steps as step (step.number)}
			<li class={step.state}>
				<button
					data-step={step.number}
					aria-current={step.state === 'current' ? 'step' : undefined}
					aria-label="{step.number} {step.name}{step.done ? ', done' : ''}"
					title="Go to step {step.number}, {step.name} ({STATES[step.state]})"
					onclick={() =>
						document.getElementById(`step${step.number}`)?.scrollIntoView({ behavior: 'smooth' })}
				>
					{step.done ? '✓ ' : ''}{step.number}<span class="name">&nbsp;{step.name}</span>
				</button>
			</li>
		{/each}
	</ol>
</nav>
