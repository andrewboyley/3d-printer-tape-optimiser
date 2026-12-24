<!--
	@component The named tape saving choices, and what the last choice did to the plan. No props.
-->
<script lang="ts">
	import { planStale } from '../../domain/session/fitting.ts';
	import { updateSettings } from '../../application/session-files.ts';
	import { planChange, planFigures } from '../view-model/reports.ts';
	import { samePrices, TAPE_SAVINGS, tapeSavingName } from '../view-model/summaries.ts';
	import { useUi } from '../state/ui.ts';

	const { app } = useUi();
	const settings = $derived(app.session.settings);
	const choices = $derived(
		TAPE_SAVINGS.some((choice) => samePrices(choice, settings))
			? TAPE_SAVINGS
			: [
					...TAPE_SAVINGS,
					{
						tapeCost: settings.tapeCost,
						pieceCost: settings.pieceCost,
						name: tapeSavingName(settings),
						hint: 'The saved value.'
					}
				]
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
	{#each choices as choice (choice.name)}
		<label title={choice.hint}>
			<input
				type="radio"
				name="tapeCost"
				title={choice.hint}
				checked={samePrices(choice, settings)}
				onchange={() => {
					const { tapeCost, pieceCost } = choice;
					void app.run((context) => updateSettings(context, { tapeCost, pieceCost }));
				}}
			/>
			<!-- One box, so that the hint runs on after the name where the label is a flex row. -->
			<span>{choice.name} <span class="muted">{choice.hint}</span></span>
		</label>
	{/each}
	<div id="tapeChange" class="muted" role="status">
		{planStale(app.session) ? '' : change}
	</div>
</fieldset>
