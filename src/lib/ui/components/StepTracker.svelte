<!--
	@component The five steps with their state; a step button opens its card and scrolls to it. Narrow screens show
	numbers only. No props.
-->
<script lang="ts">
	import type { StepState } from '../view-model/steps.ts';
	import { useUi } from '../state/ui.ts';

	const { app } = useUi();
	const STATES: Record<StepState, string> = {
		current: 'do this next',
		done: 'done',
		locked: 'needs an earlier step first',
		optional: 'optional, you can skip it',
		todo: 'not done yet'
	};
</script>

<nav class="card" aria-label="Progress">
	<ol id="steps">
		{#each app.tracker.steps as step (step.number)}
			<li class={step.state}>
				<button
					data-step={step.number}
					aria-current={step.state === 'current' ? 'step' : undefined}
					aria-label="{step.number} {step.name}{step.done ? ', done' : ''}"
					title="Go to step {step.number}, {step.name} ({STATES[step.state]})"
					onclick={() => {
						const card = document.getElementById(`step${step.number}`)!;
						card.querySelector('details')!.open = true;
						card.scrollIntoView({ behavior: 'smooth' });
					}}
				>
					{step.done ? '✓ ' : ''}{step.number}<span class="name">&nbsp;{step.name}</span>
				</button>
			</li>
		{/each}
	</ol>
</nav>
