<!--
	@component The named tape saving choices, and what the last choice did to the plan. No props.
-->
<script lang="ts">
	import { planStale } from '../../domain/session/fitting.ts';
	import { updateSettings } from '../../application/session-files.ts';
	import { planChange, planFigures } from '../view-model/reports.ts';
	import { TAPE_SAVINGS, tapeSavingName } from '../view-model/summaries.ts';
	import { useUi } from '../state/ui.ts';

	const { app } = useUi();
	const cost = $derived(app.session.settings.tapeCost);
	const choices = $derived(
		TAPE_SAVINGS.some((choice) => choice.cost === cost)
			? TAPE_SAVINGS
			: [...TAPE_SAVINGS, { cost, name: tapeSavingName(cost), hint: 'The saved value.' }]
	);

	let shown: ReturnType<typeof planFigures> | null = null;
	let change = $state('');
	$effect(() => {
		const next = planFigures(app.session);
		// Also follows strips being placed, so the next plan is compared with what was left of this one.
		if (shown?.summary !== next.summary) change = planChange(shown, next);
		shown = next;
	});
</script>

<fieldset id="s_tapeCost" class="choices">
	<legend>Tape saving</legend>
	{#each choices as choice (choice.cost)}
		<label>
			<input
				type="radio"
				name="tapeCost"
				value={choice.cost}
				checked={cost === choice.cost}
				onchange={() =>
					void app.run((context) => updateSettings(context, { tapeCost: choice.cost }))}
			/>
			{choice.name} <span class="muted">{choice.hint}</span>
		</label>
	{/each}
	<div id="tapeChange" class="muted" role="status">
		{planStale(app.session) ? '' : change}
	</div>
</fieldset>
