<!--
	@component Step 2: tape model, tape settings, predicted flatness and the screw tweak. No props.
-->
<script lang="ts">
	import { planTape } from '../../application/pieces.ts';
	import { updateSettings } from '../../application/session-files.ts';
	import { formatHeight } from '../../domain/format.ts';
	import {
		planStale,
		rejectionOf,
		replanDue,
		thicknessHint
	} from '../../domain/session/fitting.ts';
	import { tapeModelOf } from '../../domain/session/state.ts';
	import { screwTweaks, tapeMetres, tiltLeftOut } from '../view-model/reports.ts';
	import { tapeSummary } from '../view-model/summaries.ts';
	import { useUi } from '../state/ui.ts';
	import { TERMS } from '../hints.ts';
	import CommandButton from './CommandButton.svelte';
	import CommandGroup from './CommandGroup.svelte';
	import InfoTip from './InfoTip.svelte';
	import NumberSetting from './NumberSetting.svelte';
	import StepCard from './StepCard.svelte';
	import TapeSaving from './TapeSaving.svelte';

	const { app } = useUi();
	const { printerControl } = app.capabilities;
	const TILT_HINT =
		'Assume you will turn the screws to remove tilt, so tape only fixes what is not flat';
	const HALF_WIDTH_HINT =
		'Off: only strips of the full roll width, so no cutting along the roll. A bit less flat on some beds';
	const session = $derived(app.session);
	const model = $derived(tapeModelOf(session));
	const tweaks = $derived(screwTweaks(session));
	const leftOut = $derived(tiltLeftOut(session));
	const metres = $derived(tapeMetres(session));
	// A plan about to be redone unasked needs no message.
	const stale = $derived(planStale(session) && !replanDue(session));
	const tilt = $derived(session.planSummary?.inputs?.allowTilt ?? session.settings.allowTilt);
	const rejection = $derived(rejectionOf(session));
	const hint = $derived(thicknessHint(session));
	const summary = $derived(session.measurements.length ? session.planSummary : null);
</script>

<StepCard step={2} title="Plan">
	<div id="params">
		<span title="How the plan expects the plate to respond to tape">Tape model:</span>
		<InfoTip
			term="effective height"
			text="How much one layer of tape really raises the surface under a wide strip, in mm."
		/>
		<b>{formatHeight(model.height)} mm</b>,
		<InfoTip
			term="bridging ℓ"
			text="How far the plate spreads a step, in mm; the larger it is, the less a narrow strip raises the surface."
		/>
		<b>{model.bridgingLength} mm</b>
		{#if session.fitted}
			<span
				class="ok"
				title="Residual: how far the fitted model is from the measurements (RMS, mm)"
			>
				(fitted from {session.fitted.sampleCount} measured points, residual {formatHeight(
					session.fitted.rms
				)} mm)
			</span>
		{:else}
			<span class="muted" title="Not yet fitted from your measurements">
				(starting guesses: refined by measuring again after taping)
			</span>
		{/if}
	</div>
	<div id="fitRejected" role="status">
		{#if rejection}
			<div class="warn">{rejection.action}</div>
			<div>{rejection.reason}</div>
		{/if}
		{#if hint}<div>{hint}</div>{/if}
	</div>
	<CommandGroup>
		<CommandButton
			id="bPlan"
			why={app.blockers.plan}
			hint="Works out the strips again from the latest measurement and tape settings"
			onclick={() => app.compute('Planning…', planTape)}
			caption="Re-plan"
		/>
		<span id="planStale" class="warn" role="status">
			{stale ? 'Settings changed: re-plan to use them.' : ''}
		</span>
	</CommandGroup>
	<details class="sub">
		<summary title="Roll, starting guesses and limits the plan uses">
			Tape settings<span class="sum" id="sumTape">{tapeSummary(session.settings)}</span>
		</summary>
		<NumberSetting
			id="s_W"
			setting="tapeWidth"
			label="Roll width (mm)"
			step={1}
			hint="Width of your tape roll; strips are cut at full or half this width, in mm"
		/>
		<NumberSetting
			id="s_maxLayers"
			setting="maxLayers"
			label="Max layers"
			step={1}
			hint="Most layers of tape the plan may stack in one place"
		/>
		<InfoTip label="About layers">
			Identical or overlapping strips stack, one layer each. The limit applies to every 10 mm cell
			of the bed.
		</InfoTip>
		<label title={HALF_WIDTH_HINT}>
			<input
				type="checkbox"
				id="s_halfWidth"
				title={HALF_WIDTH_HINT}
				checked={session.settings.allowHalfWidth}
				onchange={(event) => {
					const allowHalfWidth = event.currentTarget.checked;
					void app.run((context) => updateSettings(context, { allowHalfWidth }));
				}}
			/> Allow cutting the roll lengthwise (half-width strips)
		</label>
		<TapeSaving />
		<label title={TILT_HINT}>
			<input
				type="checkbox"
				id="s_tilt"
				title={TILT_HINT}
				checked={session.settings.allowTilt}
				onchange={(event) => {
					const allowTilt = event.currentTarget.checked;
					void app.run((context) => updateSettings(context, { allowTilt }));
				}}
			/> Let screws remove tilt (tape only the non-flat part)
		</label>
		<details class="sub">
			<summary title="Values used until your measurements fit the real ones">
				Advanced: starting guesses
			</summary>
			<div class="muted">
				Used until measurements replace them, and measurements far from them are not believed.
				Thickness: how much one layer raises the bed, usually about the tape's own thickness.
				Bridging ℓ: how far the plate spreads a step.
			</div>
			<NumberSetting
				id="s_h"
				setting="tapeHeight"
				label="Tape thickness (mm)"
				hint="Thickness of one layer in mm; measurements far from it are not believed"
				step={0.005}
			/><br />
			<NumberSetting
				id="s_l"
				setting="bridgingLength"
				label="Sheet bridging ℓ (mm)"
				hint="How far the plate spreads a step in mm; measurements far from it are not believed"
				step={1}
			/>
		</details>
	</details>
	<div id="planStats">
		{#if summary}
			<div class="stats">
				Flatness now (plane removed{tilt ? ', tilt allowed' : ''}):
				<InfoTip term="RMS" text={TERMS.rms} />
				<b>{formatHeight(summary.before.rms)}</b>,
				<InfoTip term="peak-to-peak" text={TERMS.peakToPeak} />
				<b>{formatHeight(summary.before.pv)}</b>
				mm. After the {session.planned.length} planned piece(s): RMS
				<b>{formatHeight(summary.after.rms)}</b>, peak-to-peak
				<b>{formatHeight(summary.after.pv)}</b>
				mm (predicted).
				{#if session.planned.length}
					<span title="Length of roll the planned pieces use; half-width strips count half">
						Uses about <b id="tapeLength">{metres.toFixed(1)} m</b> of tape.
					</span>
				{/if}
				<span class="muted" title="Strip sizes and positions the planner compared">
					{summary.candidateCount} candidate strips checked.
				</span>
				{#if !session.planned.length}
					<span
						class="ok"
						title="Probe noise: gains this small cannot be told from measuring error"
					>
						No piece improves it by more than probe noise.
					</span>
				{/if}
			</div>
		{/if}
	</div>
	<div id="screws">
		{#if tweaks.length}
			<h3>
				<span title="Screw turns the plan expects; the reference screw stays as it is">
					Screw tweak assumed by this plan (do it before taping, then {printerControl
						? 're-measure'
						: 'paste a new mesh'})
				</span>
			</h3>
			{#each tweaks as tweak (tweak)}
				<div title="Screw: height change needed, then which way and how far to turn it">
					{tweak}
				</div>
			{/each}
		{:else if leftOut}
			<p id="tiltLeftOut">
				<b>This plan leaves {leftOut} mm of tilt to your bed screws.</b> Level the bed before
				taping, then {printerControl ? 're-measure' : 'paste a new mesh'}. Add three or more screws
				under Printer &amp; bed to see how far to turn each. No screws? Turn off “Let screws remove
				tilt” in Tape settings.
			</p>
		{/if}
	</div>
</StepCard>
