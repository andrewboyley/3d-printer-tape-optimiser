<!--
	@component Sticky top bar: connection badge, printer address, emergency stop and the run bar. On narrow
	or short screens it is one row: the badge shrinks to its dot and the address opens from a button. The
	hosted build shows only an "Offline" badge instead of everything that talks to a printer.
	Props: `height` (bindable), the bar's height in px.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { connectPrinter } from '../../application/connect-printer.ts';
	import { emergencyStop } from '../../application/machine-actions.ts';
	import { printerSummary } from '../view-model/printer-summary.ts';
	import { useUi } from '../state/ui.ts';
	import GitHubLink from './GitHubLink.svelte';
	import InfoTip from './InfoTip.svelte';

	let { height = $bindable(0) }: { height?: number } = $props();
	const { app } = useUi();
	const { printerControl } = app.capabilities;
	const summary = $derived(printerSummary(app.connection, app.status));
	const saved = $derived(app.session.settings.host);
	let host = $derived(saved);
	/** Only matters on narrow or short screens. */
	let showAddress = $state(false);
	const why = $derived(host.trim() ? '' : 'enter the printer address');

	// The adapter explains a failed connection in the log, so no alert.
	const connect = () =>
		app.run((context) => connectPrinter(context, host), {
			alert: false,
			doing: 'Connecting to the printer…'
		});
	const stop = () => app.run(emergencyStop, { alert: false, doing: 'Sending emergency stop…' });

	onMount(() => {
		if (!printerControl) app.log.notify('Paste your bed mesh in step 1.');
		else if (saved) void connect();
		else app.log.notify('Enter the printer address and press Connect.');
	});
</script>

<header bind:offsetHeight={height}>
	<div class="bar">
		<h1>Bed tape planner</h1>
		{#if printerControl}
			<div
				id="conn"
				role="status"
				title="{summary.badge} (printer state, homed axes, bed temperature now → target)"
			>
				<span id="dot" class={summary.tone}></span><span id="connText">{summary.badge}</span>
			</div>
			<button
				id="bHostToggle"
				type="button"
				aria-label="Printer address"
				title="Show or hide the printer address"
				aria-expanded={showAddress}
				aria-controls="connForm"
				onclick={() => (showAddress = !showAddress)}
			>
				⚙
			</button>
			<form
				id="connForm"
				class={[showAddress && 'open']}
				onsubmit={(event) => {
					event.preventDefault();
					if (!why) void connect();
				}}
			>
				<label for="host" title="Address of the printer's Moonraker server">Moonraker host</label>
				<input
					id="host"
					size="18"
					placeholder="printer address"
					title="Address of the printer, as you use it for Mainsail or Fluidd"
					bind:value={host}
				/>
				<button
					id="bConnect"
					disabled={!!why}
					aria-busy={app.connection === 'connecting' || undefined}
					title={why || 'Connect to the printer at this address'}
				>
					Connect
				</button>
				<InfoTip label="Connection help" right>
					Works with any Klipper printer that has a Z probe and Moonraker. Enter the address you use
					for Mainsail or Fluidd, e.g. <code>192.168.1.50</code> or <code>printer.local</code>.<br
					/>Browsers only connect if Moonraker trusts this page's origin (CORS): run the app
					locally, or add its origin to <code>cors_domains</code> in <code>moonraker.conf</code>.
				</InfoTip>
			</form>
			<button
				class="danger"
				id="bEstop"
				title="Halts the printer at once (M112); Klipper needs a firmware restart afterwards"
				onclick={stop}
			>
				EMERGENCY STOP
			</button>
		{:else}
			<div id="offline">
				<span title="This copy cannot reach a printer; meshes are pasted in step 1.">
					Offline: paste mesh
				</span>
				<InfoTip label="About offline mode" right>
					This hosted copy never talks to a printer. Paste a bed mesh from Klipper, Marlin, Prusa or
					RepRapFirmware and it plans the tape. Probing, homing and reading screws from Klipper need
					the app
					<a href="https://github.com/andrewboyley/3d-printer-tape-optimiser#readme">
						run locally next to the printer
					</a>.
				</InfoTip>
			</div>
		{/if}
		<a
			id="help"
			href={resolve('/help')}
			data-sveltekit-reload
			target={app.progress ? '_blank' : undefined}
			aria-label="How it works"
			title="How it works"
		>
			<svg viewBox="0 0 16 16" width="22" height="22" aria-hidden="true" fill="none">
				<circle cx="8" cy="8" r="7" stroke="currentColor" stroke-width="1.8" />
				<path
					d="M5.9 6.2a2.1 2.1 0 1 1 3 1.9c-.6.3-.9.7-.9 1.4v.2"
					stroke="currentColor"
					stroke-width="1.6"
				/>
				<circle cx="8" cy="12" r="1.1" fill="currentColor" />
			</svg>
		</a>
		<GitHubLink />
	</div>
	<div id="runBar" hidden={!app.activity}>
		<span id="progress" role="status" title="What the app is doing now">{app.activity}</span>
		<button
			id="bStop"
			hidden={!app.measuring}
			title="Stops once the running command is done: a probe point, heating, homing or levelling. Only EMERGENCY STOP aborts a move at once"
			onclick={() => app.stopMeasuring()}
		>
			Stop
		</button>
	</div>
</header>
