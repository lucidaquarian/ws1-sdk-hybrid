/**
 * Compatibility layer for apps written against ws1-sdk-cordova-plugin's
 * `window.plugins.airwatch` callback API. It forwards to {@link WS1SdkPlugin}.
 *
 * Differences from the upstream plugin, all deliberate:
 * - Every call ends in exactly one callback (upstream could call none or two).
 * - Error callbacks receive a message string. `openFile` keeps the upstream
 *   numeric codes (1 = path not specified, 2 = file not found).
 * - The event listener receives every SDK event on both platforms (upstream
 *   Android only sent initSuccess / initFailure).
 * - setSDKEventListener always reports the init result, also when the SDK was
 *   already running, and never reports the same result twice in a row.
 */
import { WS1ErrorCode } from '../definitions';
import type { WS1EventName, WS1ListenerHandle, WS1SdkPlugin } from '../definitions';
import { toWS1Error } from '../errors';

type Success<T = unknown> = (value: T) => void;
type Failure = (error: unknown) => void;
export type AirwatchEventListener = (eventName: string, eventData: Record<string, unknown>) => void;

export interface AirwatchCompat {
  setSDKEventListener(listener: AirwatchEventListener): void;
  setLoadURLEventListener(listener: AirwatchEventListener, url: string): void;
  groupId(success?: Success<string | null>, failure?: Failure): void;
  username(success?: Success<string | null>, failure?: Failure): void;
  serverName(success?: Success<string | null>, failure?: Failure): void;
  allowCopyPaste(success?: Success<boolean>, failure?: Failure): void;
  allowOffline(success?: Success<boolean>, failure?: Failure): void;
  restrictDocumentToApps(success?: Success<boolean>, failure?: Failure): void;
  allowedApplications(success?: Success<string[]>, failure?: Failure): void;
  customSettings(success?: Success<string | null>, failure?: Failure): void;
  isCompromised(success?: Success<boolean>, failure?: Failure): void;
  isCompliant(success?: Success<boolean>, failure?: Failure): void;
  openFile(path: string, success?: Success<number>, failure?: Failure): void;
  registerPushNotificationToken(token: string, success?: Success<boolean>, failure?: Failure): void;
  loadURL(url: string, success?: Success<void>, failure?: Failure): void;
}

/** Every event the SDK can emit; the legacy listener receives all of them. */
export const ALL_EVENTS: WS1EventName[] = [
  'initSuccess',
  'initFailure',
  'wipe',
  'lock',
  'unlock',
  'stopNetworkActivity',
  'resumeNetworkActivity',
  'loadSuccess',
  'loadFailure',
];

/** Upstream openFile error codes. */
export const OPEN_FILE_PATH_NOT_SPECIFIED = 1;
export const OPEN_FILE_NOT_FOUND = 2;

function message(err: unknown): string {
  return toWS1Error(err).message;
}

export function createAirwatchCompat(sdk: WS1SdkPlugin): AirwatchCompat {
  let listener: AirwatchEventListener | null = null;
  let handles: WS1ListenerHandle[] = [];
  let subscription: Promise<unknown> = Promise.resolve();
  // The init outcome last passed to the listener: the same one is not passed twice in a row,
  // whether it came as an event or from the result of initialize().
  let initOutcome: 'initSuccess' | 'initFailure' | null = null;

  const run = <T, R>(promise: () => Promise<T>, map: (v: T) => R, success?: Success<R>, failure?: Failure) => {
    let p: Promise<T>;
    try {
      p = promise();
    } catch (err) {
      p = Promise.reject(err);
    }
    p.then(
      (v) => success?.(map(v)),
      (err) => failure?.(message(err)),
    );
  };

  const deliver = (name: WS1EventName, data: Record<string, unknown>) => {
    if (name === 'initSuccess' || name === 'initFailure') {
      if (initOutcome === name) return;
      initOutcome = name;
    }
    listener?.(name, data);
  };

  // Subscribes again on every call, replacing the previous subscription, so that a listener
  // set after removeAllListeners() receives events again.
  const setListener = (fn: AirwatchEventListener) => {
    listener = fn;
    subscription = subscription
      .then(async () => {
        const previous = handles;
        handles = [];
        await Promise.all(previous.map((h) => h.remove().catch(() => undefined)));
        handles = await Promise.all(
          ALL_EVENTS.map((name) =>
            sdk.addListener(name, (data) => deliver(name, (data ?? {}) as Record<string, unknown>)),
          ),
        );
      })
      .catch((err) => console.error('[ws1-sdk-hybrid] airwatch compat: could not subscribe to events', err));
    return subscription;
  };

  return {
    setSDKEventListener(fn) {
      // Upstream: setting the listener starts the SDK and the result arrives as an event. The
      // SDK does not repeat initSuccess when it is already running (for example after a page
      // reload), so the result of initialize() is passed on when the event did not come.
      initOutcome = null;
      void setListener(fn).then(() =>
        sdk.initialize().then(
          () => deliver('initSuccess', {}),
          (err) => deliver('initFailure', { reason: message(err) }),
        ),
      );
    },
    setLoadURLEventListener(fn, url) {
      void setListener(fn).then(() =>
        sdk.loadURL({ url }).catch((err) => listener?.('loadFailure', { error: message(err) })),
      );
    },
    groupId: (s, f) =>
      run(
        () => sdk.getGroupId(),
        (r) => r.value,
        s,
        f,
      ),
    username: (s, f) =>
      run(
        () => sdk.getUsername(),
        (r) => r.value,
        s,
        f,
      ),
    serverName: (s, f) =>
      run(
        () => sdk.getServerName(),
        (r) => r.value,
        s,
        f,
      ),
    allowCopyPaste: (s, f) =>
      run(
        () => sdk.allowCopyPaste(),
        (r) => r.value,
        s,
        f,
      ),
    allowOffline: (s, f) =>
      run(
        () => sdk.allowOffline(),
        (r) => r.value,
        s,
        f,
      ),
    restrictDocumentToApps: (s, f) =>
      run(
        () => sdk.restrictDocumentToApps(),
        (r) => r.value,
        s,
        f,
      ),
    allowedApplications: (s, f) =>
      run(
        () => sdk.getAllowedApplications(),
        (r) => r.applications,
        s,
        f,
      ),
    customSettings: (s, f) =>
      run(
        () => sdk.getCustomSettings(),
        (r) => r.value,
        s,
        f,
      ),
    isCompromised: (s, f) =>
      run(
        () => sdk.isCompromised(),
        (r) => r.value,
        s,
        f,
      ),
    isCompliant: (s, f) =>
      run(
        () => sdk.isCompliant(),
        (r) => r.value,
        s,
        f,
      ),
    openFile(path, success, failure) {
      if (typeof path !== 'string' || path.length === 0) {
        failure?.(OPEN_FILE_PATH_NOT_SPECIFIED);
        return;
      }
      sdk.openFile({ path }).then(
        () => success?.(0),
        (err) => {
          const e = toWS1Error(err);
          if (e.code === WS1ErrorCode.FileNotFound) failure?.(OPEN_FILE_NOT_FOUND);
          else if (e.code === WS1ErrorCode.InvalidArgument) failure?.(OPEN_FILE_PATH_NOT_SPECIFIED);
          else failure?.(e.message);
        },
      );
    },
    registerPushNotificationToken: (token, s, f) =>
      run(
        () => sdk.registerPushToken({ token }),
        () => true,
        s,
        f,
      ),
    loadURL: (url, s, f) =>
      run(
        () => sdk.loadURL({ url }),
        () => undefined,
        s,
        f,
      ),
  };
}

/**
 * Installs the compatibility layer at `window.plugins.airwatch` (Capacitor apps
 * call this once; the Cordova plugin installs it automatically).
 */
export function installAirwatchCompat(sdk: WS1SdkPlugin): AirwatchCompat {
  const compat = createAirwatchCompat(sdk);
  const g = globalThis as { plugins?: Record<string, unknown> };
  g.plugins = g.plugins ?? {};
  g.plugins.airwatch = compat;
  return compat;
}
