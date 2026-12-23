<!--
	@component Buttons that share one line explaining in words why any of them are disabled. Captioned
	`CommandButton`s inside join by themselves.
	Props: `children`, `others` (`[button id, caption, reason]` of buttons that cannot join).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { provideCommandGroup, type Command } from '../state/command-group.ts';
	import { unavailableText } from '../view-model/blockers.ts';

	let { children, others = [] }: { children: Snippet; others?: [string, string, string][] } =
		$props();

	const joined = new SvelteSet<Command>();
	provideCommandGroup((command) => {
		joined.add(command);
		return () => joined.delete(command);
	});
	const commands = $derived([
		...[...joined].map(({ id, caption, why }) => [id, caption, why] as const),
		...others
	]);
</script>

{@render children()}
<span class="why" data-why={commands.map(([id]) => id).join(' ')}>
	{unavailableText(commands.map(([, caption, why]) => [caption, why]))}
</span>
