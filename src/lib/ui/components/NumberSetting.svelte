<!--
	@component A labelled number input bound to one setting; unusable input is reverted.
	Props: `id`, `setting` (key), `label`, and optional `hint`, `step` and `min`.
-->
<script lang="ts">
	import { updateSettings } from '../../application/session-files.ts';
	import type { Settings } from '../../domain/settings.ts';
	import { useUi } from '../state/ui.ts';

	type NumberKey = {
		[K in keyof Settings]: Settings[K] extends number ? K : never;
	}[keyof Settings];

	let {
		id,
		setting,
		label,
		hint,
		step,
		min
	}: {
		id: string;
		setting: NumberKey;
		label: string;
		hint?: string;
		step?: number;
		min?: number;
	} = $props();
	const { app } = useUi();

	function change(input: HTMLInputElement) {
		try {
			if (input.value !== '')
				app.call((context) => updateSettings(context, { [setting]: Number(input.value) }));
		} catch (error) {
			app.log.notify((error as Error).message);
		}
		input.value = String(app.session.settings[setting]);
	}
</script>

<label title={hint}>
	{label}
	<input
		{id}
		type="number"
		{step}
		{min}
		title={hint}
		value={app.session.settings[setting]}
		onchange={(event) => change(event.currentTarget)}
	/>
</label>
