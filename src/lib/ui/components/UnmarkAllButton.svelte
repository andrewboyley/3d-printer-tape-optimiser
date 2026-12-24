<!--
	@component "Unmark all", shown once two or more strips can go back into the plan.
	Props: `id`.
-->
<script lang="ts">
	import { unplaceAllStrips } from '../../application/pieces.ts';
	import { unmarkablePieces } from '../../domain/session/pieces.ts';
	import { stripCount } from '../view-model/strips.ts';
	import { unmarkQuestion } from '../view-model/summaries.ts';
	import { useUi } from '../state/ui.ts';
	import CommandButton from './CommandButton.svelte';

	let { id }: { id: string } = $props();
	const { app, map } = useUi();
	const unmarkable = $derived(unmarkablePieces(app.session));
	const strips = $derived(stripCount(unmarkable));

	async function unmark() {
		const ids = new Set(unmarkable.map((piece) => piece.id));
		const measured = app.session.placed.filter((piece) => !ids.has(piece.id));
		if (!confirm(unmarkQuestion(unmarkable, measured))) return;
		await app.run(unplaceAllStrips);
		map.select(null);
		map.hovered = null;
	}
</script>

{#if strips > 1}
	<CommandButton
		{id}
		why={app.blockers.session}
		hint="Puts every strip not yet measured back into the plan, after asking"
		onclick={unmark}
	>
		Unmark all
	</CommandButton>
{/if}
