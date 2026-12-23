<!--
	@component Corrects the recorded position of one placed layer.
	Props: `piece`, and `layered` when it is one of several stacked layers.
-->
<script lang="ts">
	import { correctStripPosition } from '../../application/pieces.ts';
	import type { Piece, Rect } from '../../domain/types.ts';
	import { useUi } from '../state/ui.ts';

	let { piece, layered }: { piece: Piece; layered: boolean } = $props();
	const { app } = useUi();
	const SIDES: [keyof Rect, string][] = [
		['x0', 'left'],
		['x1', 'right'],
		['y0', 'front'],
		['y1', 'back']
	];

	const hintOf = (side: keyof Rect, label: string) =>
		`Where the strip's ${label} side really is, mm from the bed's ${side[0] === 'x' ? 'left' : 'front'} edge`;

	async function correct(side: keyof Rect, input: HTMLInputElement) {
		if (input.value !== '')
			await app.run((context) =>
				correctStripPosition(context, piece.id, side, Number(input.value))
			);
		input.value = String(app.session.placed.find(({ id }) => id === piece.id)?.[side] ?? '');
	}
</script>

<details>
	<summary title="Enter where the tape really ended up, if not where planned">
		Correct the position{layered ? ` of layer ✓${piece.id}` : ''}
	</summary>
	{#each SIDES as [side, label] (side)}
		<label title={hintOf(side, label)}>
			{label}
			<input
				type="number"
				step="0.5"
				data-edit={piece.id}
				data-k={side}
				value={piece[side]}
				title={hintOf(side, label)}
				onchange={(event) => correct(side, event.currentTarget)}
			/>
		</label>
	{/each}
</details>
