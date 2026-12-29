/**
 * Public API of ws1-sdk-hybrid. The same interface is served by the Capacitor
 * plugin (`import { WS1Sdk } from '@lucidaquarian/ws1-sdk-hybrid'`) and by the Cordova
 * plugin (`window.WS1Sdk`, or `import { WS1Sdk } from '@lucidaquarian/ws1-sdk-hybrid/cordova'`).
 */

/** Handle returned by {@link WS1SdkPlugin.addListener}. */
export interface WS1ListenerHandle {
  remove(): Promise<void>;
}

/** Payloads of the events the SDK emits, keyed by event name. */
export interface WS1EventMap {
  /** SDK finished initialization; the other methods can now be used. */
  initSuccess: Record<string, never>;
  /** SDK initialization failed (not enrolled, app not managed, …). */
  initFailure: { reason?: string };
  /** The device or app was wiped by the UEM console. */
  wipe: Record<string, never>;
  /** The SDK locked the app (passcode / SSO timeout). */
  lock: Record<string, never>;
  /** The user unlocked the app. */
  unlock: Record<string, never>;
  /** iOS only: network activity must stop (for example, offline access not allowed). */
  stopNetworkActivity: { status: number };
  /** iOS only: network activity may resume. */
  resumeNetworkActivity: Record<string, never>;
  /** iOS only: result of {@link WS1SdkPlugin.loadURL}. */
  loadSuccess: { response: string | null };
  /** iOS only: failure of {@link WS1SdkPlugin.loadURL}. */
  loadFailure: { error: string | null };
}

export type WS1EventName = keyof WS1EventMap;

export type WS1EventListener<E extends WS1EventName> = (event: WS1EventMap[E]) => void;

/** Error codes used when a call is rejected. */
export enum WS1ErrorCode {
  /** The plugin is not available on this platform (for example, the web). */
  Unavailable = 'UNAVAILABLE',
  /** The method exists only on the other platform. */
  UnsupportedPlatform = 'UNSUPPORTED_PLATFORM',
  /** The SDK has not finished initializing (wait for `initSuccess`). */
  NotInitialized = 'NOT_INITIALIZED',
  /** A required argument is missing or malformed. */
  InvalidArgument = 'INVALID_ARGUMENT',
  /** `openFile`: no file at the given path. */
  FileNotFound = 'FILE_NOT_FOUND',
  /** The SDK reported an error; see `message`. */
  SdkError = 'SDK_ERROR',
  /** Not implemented yet in this version of the wrapper. */
  NotImplemented = 'NOT_IMPLEMENTED',
}

export interface WS1StringResult {
  value: string | null;
}

export interface WS1BooleanResult {
  value: boolean;
}

export interface WS1SdkPlugin {
  /**
   * Starts the SDK if it is not already running and resolves once a result is
   * known: resolves on `initSuccess`, rejects with `SDK_ERROR` on `initFailure`.
   *
   * On Android, `initFailure` is only reported when the SDK cannot start at all.
   * When the SDK blocks the app (device not enrolled, access denied), it keeps its
   * own screen in front and the promise stays pending.
   * Events emitted before any listener was attached are kept natively and
   * delivered to the first listener of that event (see {@link addListener}).
   */
  initialize(): Promise<void>;

  // Connection information
  getGroupId(): Promise<WS1StringResult>;
  getUsername(): Promise<WS1StringResult>;
  /** The Device Services server: `https://host` on iOS, as the SDK reports it on Android. */
  getServerName(): Promise<WS1StringResult>;

  // Restrictions payload
  allowCopyPaste(): Promise<WS1BooleanResult>;
  allowOffline(): Promise<WS1BooleanResult>;
  restrictDocumentToApps(): Promise<WS1BooleanResult>;
  getAllowedApplications(): Promise<{ applications: string[] }>;

  /**
   * Custom settings payload as the raw string configured in the UEM console.
   * Use {@link parseCustomSettings} to parse JSON payloads.
   */
  getCustomSettings(): Promise<WS1StringResult>;

  // Device and app state
  isCompromised(): Promise<WS1BooleanResult>;
  isCompliant(): Promise<WS1BooleanResult>;
  isEnrolled(): Promise<WS1BooleanResult>;

  /** Registers the app's push token (FCM on Android, APNs on iOS) with the SDK. */
  registerPushToken(options: { token: string }): Promise<void>;

  /**
   * Opens a file subject to the DLP settings in the UEM console.
   * Rejects with `FILE_NOT_FOUND` or `INVALID_ARGUMENT`.
   */
  openFile(options: { path: string }): Promise<void>;

  /** iOS only: loads a URL through the SDK (tunnel / integrated auth). Results arrive as `loadSuccess` / `loadFailure`. */
  loadURL(options: { url: string }): Promise<void>;

  /** Encrypts a UTF-8 string with the SDK-managed key. Returns base64. */
  encrypt(options: { data: string }): Promise<{ value: string }>;
  /** Decrypts a base64 string produced by {@link WS1SdkPlugin.encrypt}. */
  decrypt(options: { data: string }): Promise<{ value: string }>;

  /** Android only: logs the user out (only when SSO is disabled). */
  logout(): Promise<void>;
  /** Android only: starts the change-passcode flow (SSO disabled, passcode auth). */
  changePasscode(): Promise<void>;
  /** Android only: locks the SDK session immediately. */
  lockSession(): Promise<void>;

  /**
   * Listens for an SDK event. Events emitted while the event had no listener are
   * delivered to its first listener: at most 20 per event, and without the ones a
   * later opposite event made stale (`lock`/`unlock`,
   * `stopNetworkActivity`/`resumeNetworkActivity`, `initSuccess`/`initFailure`).
   */
  addListener<E extends WS1EventName>(eventName: E, listener: WS1EventListener<E>): Promise<WS1ListenerHandle>;
  removeAllListeners(): Promise<void>;
}
