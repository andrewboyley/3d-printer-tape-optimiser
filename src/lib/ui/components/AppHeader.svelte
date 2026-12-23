<!--
	@component Sticky top bar: connection badge, printer address, emergency stop and the run bar. On narrow
	screens it is one row: the badge shrinks to its dot and the address opens from a button. The hosted
	build shows only an "Offline" badge instead of everything that talks to a printer.
	Props: `height` (bindable), the bar's height in px.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { connectPrinter } from '../../application/connect-printer.ts';
	import { emergencyStop } from '../../application/machine-actions.ts';
	import { printerSummary } from '../view-model/printer-summary.ts';
	import { useUi } from '../state/ui.ts';
	import InfoTip from './InfoTip.svelte';

	let { height = $bindable(0) }: { height?: number } = $props();
	const { app } = useUi();
	const { printerControl } = app.capabilities;
	const summary = $derived(printerSummary(app.connection, app.status));
	const saved = $derived(app.session.settings.host);
	let host = $derived(saved);
	/** Only matters on narrow screens. */
	let showAddress = $state(false);
	const why = $derived(host.trim() ? '' : 'enter the printer address');

	// The adapter explains a failed connection in the log, so no alert.
	const connect = () =>
		connectPrinter(app.live, host).catch((error: Error) =>
			app.log.notify(`ERROR: ${error.message}`)
		);
	const stop = () =>
		emergencyStop(app.live).catch((error: Error) => app.log.notify(`ERROR: ${error.message}`));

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
					RepRapFirmware and it plans the tape. Probing, homing, line-scan calibration and reading
					screws from Klipper need the app
					<a href="https://github.com/andrewboyley/3d-printer-tape-optimiser#readme">
						run locally next to the printer
					</a>.
				</InfoTip>
			</div>
		{/if}
		<a
			id="github"
			href="https://github.com/andrewboyley/3d-printer-tape-optimiser"
			target="_blank"
			rel="noopener"
			aria-label="Source code on GitHub"
			title="Source code on GitHub"
		>
			<svg viewBox="0 0 16 16" width="22" height="22" aria-hidden="true" fill="currentColor">
				<path
					d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
				/>
			</svg>
		</a>
	</div>
	<div id="runBar" hidden={!app.progress}>
		<span id="progress" role="status" title="What the app is doing now">{app.progress}</span>
		<button
			id="bStop"
			hidden={!app.measuring}
			title="Finishes the point being probed, then stops measuring"
			onclick={() => app.stopMeasuring()}
		>
			Stop after current point
		</button>
	</div>
</header>
