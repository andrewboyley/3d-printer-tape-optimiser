<!--
	@component One row of the screw table, with field errors and a delete button.
	Props: `index` into the editor's rows.
-->
<script lang="ts">
	import { screwEntryErrors } from '../../domain/screws.ts';
	import { needsRulerCheck, referenceRow } from '../view-model/screw-rows.ts';
	import { useUi } from '../state/ui.ts';

	let { index }: { index: number } = $props();
	const { app, screws } = useUi();
	const row = $derived(screws.rows[index]);
	const errors = $derived(screwEntryErrors(row, app.session.settings));
	const starred = $derived(referenceRow(app.session, screws.rows) === index);
	const FIELDS = [
		['name', 'Name', 'Name used in the screw tweak'],
		['x', 'X', "Distance from the bed's left edge, mm"],
		['y', 'Y', "Distance from the bed's front edge, mm"]
	] as const;

	function edit(field: 'name' | 'x' | 'y', text: string) {
		row[field] = text;
		if (field !== 'name') delete row.probed;
		screws.commit();
	}
</script>

<tr>
	<td class="nowrap" title="Number of the screw on the map">
		{index + 1}
		{#if starred}
			<span
				role="img"
				aria-label="reference"
				title="Leave this one: turning the others takes the least work"
			>
				★
			</span>
		{/if}
	</td>
	{#each FIELDS as [field, label, hint] (field)}
		<td>
			<input
				type="text"
				inputmode={field === 'name' ? undefined : 'decimal'}
				data-i={index}
				data-f={field}
				value={row[field]}
				class={[errors[field] && 'bad']}
				title={errors[field] ?? hint}
				aria-invalid={!!errors[field]}
				aria-label="{label} of screw {index + 1}"
				oninput={(event) => edit(field, event.currentTarget.value)}
			/>
			{#if field === 'name'}
				{#each Object.values(errors) as error (error)}<div class="err">{error}</div>{/each}
				{#if needsRulerCheck(row, app.reach)}
					<span
						class="badge"
						title="Read from screws_tilt_adjust and at the edge of probe reach: the real screw may be further out"
					>
						check with a ruler
					</span>
				{/if}
			{/if}
		</td>
	{/each}
	<td class="nowrap">
		<button
			aria-label="Delete screw {index + 1}"
			title="Delete this screw"
			onclick={() => screws.remove(index)}
		>
			✕
		</button>
	</td>
</tr>
