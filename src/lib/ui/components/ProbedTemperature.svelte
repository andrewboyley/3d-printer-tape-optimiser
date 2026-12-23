<!--
	@component Asks how hot the bed was when a mesh was probed, and warns before recording if it
	cannot be compared with the last measurement.
	Props: `id`, `label`, `value` (`undefined` while unknown) and `oninput`, given `null` for an empty field.
-->
<script lang="ts">
	import { temperatureBlocker } from '../../application/record-mesh.ts';
	import { LIMITS } from '../../domain/settings.ts';
	import { temperatureWarning } from '../view-model/reports.ts';
	import { useUi } from '../state/ui.ts';

	let {
		id,
		label = 'Bed temperature when this mesh was probed (°C)',
		value,
		oninput
	}: {
		id: string;
		label?: string;
		value: number | undefined;
		oninput: (value: number | null) => void;
	} = $props();
	const { app } = useUi();
	const HINT = 'How hot the bed was while probing, not now; 0 means cold, heater off';
	const error = $derived(value === undefined ? '' : temperatureBlocker(value));
	const warning = $derived(error ? '' : temperatureWarning(app.session, value));
</script>

<div class="probed">
	<label title={HINT}>
		{label}
		<input
			{id}
			type="number"
			required
			step="any"
			min={LIMITS.measureTemperature.min}
			max={LIMITS.measureTemperature.max}
			title={HINT}
			value={value ?? ''}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby="{id}Help"
			oninput={(event) => {
				const typed = event.currentTarget.value;
				oninput(typed === '' ? null : Number(typed));
			}}
		/>
	</label>
	<span id="{id}Help" class="muted">
		{value === undefined ? 'Needed. ' : ''}0 = cold, heater off
	</span>
	<div class="err" role="alert">{error}</div>
	<div id="{id}Warning" class="warn" role="status">{warning}</div>
</div>

<style>
	.probed {
		margin: 6px 0;
	}
	label {
		margin-right: 8px;
	}
</style>
