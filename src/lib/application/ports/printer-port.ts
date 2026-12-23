/**
 * @module The application's view of a Klipper printer. Adapters translate their protocol
 * (Moonraker websocket JSON-RPC) into these terms.
 */

/** Where the connection to the printer stands. */
export type ConnectionState = 'disconnected' | 'connecting' | 'connected';

/** Latest known printer state. Fields are absent until the printer has reported them. */
export interface PrinterStatus {
	/** Klipper host state: `ready`, `startup`, `shutdown` or `error`. */
	klippyState?: string;
	klippyMessage?: string;
	/** `standby`, `printing`, `paused`, … */
	printState?: string;
	/** Homed axes, e.g. `xyz`. */
	homedAxes?: string;
	/** Toolhead position `[x, y, z, …]`. */
	position?: readonly number[];
	/** Lowest travel per axis `[x, y, z, …]`. */
	axisMinimum?: readonly number[];
	/** Highest travel per axis `[x, y, z, …]`. */
	axisMaximum?: readonly number[];
	bedTemperature?: number;
	bedTarget?: number;
	idleState?: string;
}

/** Options of one G-code request. */
export interface GcodeOptions {
	/** Give up waiting after this long. The adapter chooses a default. */
	timeoutMs?: number;
}

/** Stops a subscription. */
export type Unsubscribe = () => void;

/** Everything the application asks of a printer. */
export interface PrinterPort {
	/** Current connection state. */
	readonly connectionState: ConnectionState;

	/**
	 * Opens a connection, closing any previous one.
	 *
	 * @param host - Address as the user typed it.
	 * @returns Resolves once {@link status} is populated.
	 */
	connect(host: string): Promise<void>;

	/** Closes the connection. */
	disconnect(): void;

	/** @returns The latest reported state, empty while disconnected. */
	status(): PrinterStatus;

	/**
	 * @param listener - Called whenever the status or the connection state changes.
	 * @returns Stops the calls.
	 */
	onStatusChange(listener: () => void): Unsubscribe;

	/**
	 * Runs a script and resolves when Klipper has finished it.
	 *
	 * @param script - One or more G-code lines.
	 * @param options - Request options.
	 * @throws If Klipper rejects the script, the connection drops or the time runs out.
	 */
	sendGcode(script: string, options?: GcodeOptions): Promise<void>;

	/**
	 * Output lines must be delivered before the {@link sendGcode} that caused them resolves.
	 *
	 * @param listener - Called with every G-code response line.
	 * @returns Stops the calls.
	 */
	onGcodeOutput(listener: (line: string) => void): Unsubscribe;

	/**
	 * @param objects - Klipper object names mapped to the wanted fields.
	 * @returns The objects as Klipper reports them; unvalidated.
	 */
	queryObjects(objects: Record<string, string[]>): Promise<Record<string, unknown>>;

	/** Halts the printer immediately. */
	emergencyStop(): Promise<void>;
}
