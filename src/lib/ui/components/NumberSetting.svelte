<!--
	@component A labelled number input bound to one setting. A refused value stays visible with the
	reason under it, and the setting keeps its last good value.
	Props: `id`, `setting` (key), `label`, and optional `hint` and `step`.
-->
<script lang="ts">
	import { updateSettings } from '../../application/session-files.ts';
	import { LIMITS } from '../../domain/settings.ts';
	import { useUi } from '../state/ui.ts';

	let {
		id,
		setting,
		label,
		hint,
		step
	}: {
		id: string;
		setting: keyof typeof LIMITS;
		label: string;
		hint?: string;
		step?: number;
	} = $props();
	const { app } = useUi();
	const limit = $derived(LIMITS[setting]);
	const value = $derived(app.session.settings[setting]);
	let error = $state('');

	// A value set elsewhere replaces what was typed, so its error goes too.
	$effect(() => {
		void value;
		error = '';
	});

	function change(input: HTMLInputElement) {
		// `Number('')` is 0; an empty or half typed number must be refused instead.
		const typed = input.value === '' ? NaN : Number(input.value);
		try {
			app.call((context) => updateSettings(context, { [setting]: typed }));
		} catch (failure) {
			error = (failure as Error).message;
			return;
		}
		error = '';
		input.value = String(app.session.settings[setting]);
	}
</script>

<span class="setting">
	<label title={hint}>
		{label}
		<input
			{id}
			type="number"
			step={limit.integer ? 1 : step}
			min={limit.min}
			max={limit.max}
			title={hint}
			{value}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? `${id}_error` : undefined}
			onchange={(event) => change(event.currentTarget)}
		/>
	</label>
	<span id="{id}_error" class="err" role="alert">{error}</span>
</span>
