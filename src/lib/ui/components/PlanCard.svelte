<!--
	@component Step 2: tape model, tape settings, predicted flatness and the screw tweak. No props.
-->
<script lang="ts">
	import { planTape } from '../../application/pieces.ts';
	import { updateSettings } from '../../application/session-files.ts';
	import { formatHeight } from '../../domain/format.ts';
	import { tapeModelOf } from '../../domain/session/state.ts';
	import { screwTweaks } from '../view-model/reports.ts';
	import { tapeSummary } from '../view-model/summaries.ts';
	import { HOSTED } from '../hosted.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';
	import NumberSetting from './NumberSetting.svelte';
	import StepCard from './StepCard.svelte';
	import WhyLine from './WhyLine.svelte';

	const { app } = useUi();
	const session = $derived(app.session);
	const model = $derived(tapeModelOf(session));
	const tweaks = $derived(screwTweaks(session));
	const summary = $derived(session.measurements.length ? session.planSummary : null);
</script>

<StepCard step={2} title="Plan">
	<div id="params">
		Tape model: effective height <b>{formatHeight(model.height)} mm</b>, bridging ℓ
		<b>{model.bridgingLength} mm</b>
		{#if session.fitted}
			<span class="ok">
				(fitted from {session.fitted.sampleCount} measured points, residual {formatHeight(
					session.fitted.rms
				)} mm)
			</span>
		{:else}
			<span class="muted">
				(starting guesses: {HOSTED
					? 'refined by a mesh taken after taping'
					: 'calibrate in step 3'})
			</span>
		{/if}
	</div>
	<CommandButton
		id="bPlan"
		why={app.blockers.plan}
		onclick={() => app.compute('Planning…', planTape)}
	>
		Re-plan
	</CommandButton>
	<WhyLine commands={[['bPlan', 'Re-plan', app.blockers.plan]]} />
	<details class="sub">
		<summary>
			Tape settings<span class="sum" id="sumTape">{tapeSummary(session.settings)}</span>
		</summary>
		<NumberSetting id="s_W" setting="tapeWidth" label="Roll width (mm)" step={1} />
		<NumberSetting
			id="s_h"
			setting="tapeHeight"
			label="Tape thickness (mm, starting guess)"
			step={0.005}
		/><br />
		<NumberSetting
			id="s_l"
			setting="bridgingLength"
			label="Sheet bridging ℓ (mm, starting guess)"
			step={1}
		/>
		<NumberSetting id="s_maxLayers" setting="maxLayers" label="Max layers" step={1} /><br />
		<label>
			<input
				type="checkbox"
				id="s_tilt"
				checked={session.settings.allowTilt}
				onchange={(event) => {
					const allowTilt = event.currentTarget.checked;
					void app.run((context) => updateSettings(context, { allowTilt }));
				}}
			/> Let screws remove tilt (tape only the non-flat part)
		</label>
	</details>
	<div id="planStats">
		{#if summary}
			<p>
				Flatness now (plane removed{session.settings.allowTilt ? ', tilt allowed' : ''}): RMS
				<b>{formatHeight(summary.before.rms)}</b>, peak-to-peak
				<b>{formatHeight(summary.before.pv)}</b>
				mm. After the {session.planned.length} planned piece(s): RMS
				<b>{formatHeight(summary.after.rms)}</b>, peak-to-peak
				<b>{formatHeight(summary.after.pv)}</b>
				mm (predicted).
				<span class="muted">{summary.candidateCount} candidate strips checked.</span>
				{#if !session.planned.length}
					<span class="ok">No piece improves it by more than probe noise.</span>
				{/if}
			</p>
		{/if}
	</div>
	<div id="screws">
		{#if tweaks.length}
			<h3>
				Screw tweak assumed by this plan (do it before taping, then {HOSTED
					? 'upload a new mesh'
					: 're-measure'})
			</h3>
			{#each tweaks as tweak (tweak)}<div>{tweak}</div>{/each}
		{/if}
	</div>
</StepCard>
