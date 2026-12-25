/**
 * @module The application's view of a Klipper printer. Adapters translate their protocol
 * (Moonraker websocket JSON-RPC) into these terms.
 */

/** Where the connection to the printer stands. */
export type ConnectionState = 'disconnected' | 'connecting' | 'connected';

/** Latest known printer state. Fields are absent until the printer has reported them. */
export interface PrinterStatus {
	/** Klipper host state: `ready`, `startup`, `shutdown`, `error` or `disconnected` (not running). */
	klippyState?: string;
	klippyMessage?: string;
	/** `standby`, `printing`, `paused`, …; `null` if Klipper does not track prints. */
	printState?: string | null;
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
	/** The gantry levelling the printer has; `null` for none, absent while Klipper has not said. */
	gantry?: { command: 'QUAD_GANTRY_LEVEL' | 'Z_TILT_ADJUST'; applied: boolean } | null;
	/** Klipper's `bed_mesh` object; absent without a `[bed_mesh]` section. */
	bedMesh?: KlipperBedMesh;
}

/** The loaded mesh and the saved profiles, as Klipper reports them; unvalidated. */
export interface KlipperBedMesh {
	profile_name?: unknown;
	mesh_min?: unknown;
	mesh_max?: unknown;
	probed_matrix?: unknown;
	/** Name to `{ points, mesh_params }`. */
	profiles?: Record<string, unknown>;
}

/** Options of one G-code request. */
export interface GcodeOptions {
	/** Give up waiting after this long. The adapter chooses a default. */
	timeoutMs?: number;
}

/** The bed at one moment. */
export interface BedSample {
	temperature: number;
	target: number;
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

	/**
	 * Restarts Klipper and its microcontrollers, and waits until it is ready again with
	 * {@link status} up to date.
	 *
	 * @param signal - Stops the waiting; the restart itself cannot be taken back.
	 * @throws With Klipper's message if it comes back shut down or in error, or does not come back.
	 */
	restartFirmware(signal?: AbortSignal): Promise<void>;

	/**
	 * A query, not a command.
	 *
	 * @returns The bed's recent past as far as the printer's server recorded it, one sample a second,
	 * oldest first, ending now; empty without a record.
	 * @throws If it cannot be read.
	 */
	bedHistory(): Promise<readonly BedSample[]>;

	/** Halts the printer immediately. */
	emergencyStop(): Promise<void>;
}
