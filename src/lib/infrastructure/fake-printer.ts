/** @module Scriptable in-memory {@link PrinterPort}. */
import type {
	ConnectionState,
	PrinterPort,
	PrinterStatus,
	Unsubscribe
} from '../application/ports/printer-port.ts';

/** A printer that is connected, ready and homed until a test says otherwise. */
export class FakePrinter implements PrinterPort {
	connectionState: ConnectionState = 'connected';
	currentStatus: PrinterStatus = {
		klippyState: 'ready',
		printState: 'standby',
		homedAxes: 'xyz',
		position: [0, 0, 10],
		axisMinimum: [0, 0, 0],
		axisMaximum: [235, 235, 250],
		bedTemperature: 20,
		bedTarget: 0
	};
	/** Every script received, in order. */
	readonly sentScripts: string[] = [];
	/** Answers of {@link queryObjects} by object name. */
	objects: Record<string, unknown> = {};
	/** Output lines a script produces; throw to make the script fail. */
	respond: (script: string) => string[] | Promise<string[]> = () => [];
	emergencyStops = 0;
	private readonly statusListeners = new Set<() => void>();
	private readonly outputListeners = new Set<(line: string) => void>();

	async connect(): Promise<void> {
		this.setConnection('connected');
	}

	disconnect(): void {
		this.setConnection('disconnected');
	}

	status(): PrinterStatus {
		return this.connectionState === 'connected' ? this.currentStatus : {};
	}

	onStatusChange(listener: () => void): Unsubscribe {
		this.statusListeners.add(listener);
		return () => this.statusListeners.delete(listener);
	}

	async sendGcode(script: string): Promise<void> {
		this.sentScripts.push(script);
		for (const line of await this.respond(script))
			for (const listener of this.outputListeners) listener(line);
	}

	onGcodeOutput(listener: (line: string) => void): Unsubscribe {
		this.outputListeners.add(listener);
		return () => this.outputListeners.delete(listener);
	}

	async queryObjects(objects: Record<string, string[]>): Promise<Record<string, unknown>> {
		return Object.fromEntries(Object.keys(objects).map((name) => [name, this.objects[name]]));
	}

	async emergencyStop(): Promise<void> {
		this.emergencyStops++;
	}

	private setConnection(state: ConnectionState): void {
		this.connectionState = state;
		for (const listener of this.statusListeners) listener();
	}
}
