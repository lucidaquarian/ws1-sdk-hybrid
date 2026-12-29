import { WS1ErrorCode } from '../definitions';
import type {
  WS1BooleanResult,
  WS1EventListener,
  WS1EventMap,
  WS1EventName,
  WS1ListenerHandle,
  WS1SdkPlugin,
  WS1StringResult,
} from '../definitions';
import { WS1Error, toWS1Error } from '../errors';

export type CordovaExec = (
  success: (result?: unknown) => void,
  failure: (error?: unknown) => void,
  service: string,
  action: string,
  args?: unknown[],
) => void;

/** Native service name registered in plugin.xml. */
export const SERVICE = 'WS1Sdk';

/** Most events kept for an event name that has no listener yet. */
const MAX_PENDING_PER_EVENT = 20;

interface NativeEvent {
  event: string;
  data?: Record<string, unknown> | null;
}

type AnyListener = (event: unknown) => void;

function resolveExec(): CordovaExec {
  const g = globalThis as { cordova?: { exec?: CordovaExec } };
  if (!g.cordova || typeof g.cordova.exec !== 'function') {
    throw new WS1Error(WS1ErrorCode.Unavailable, 'Cordova is not available (is deviceready fired?).');
  }
  return g.cordova.exec;
}

/**
 * Cordova implementation of {@link WS1SdkPlugin} on top of `cordova.exec`.
 *
 * Native contract: every action takes at most one options object, succeeds
 * with a plain object (or nothing) and fails with `{ code, message }`. Events
 * come through one persistent `subscribeEvents` callback as `{ event, data }`.
 */
export class CordovaWS1Sdk implements WS1SdkPlugin {
  private readonly listeners = new Map<string, Set<AnyListener>>();
  private readonly pending = new Map<string, unknown[]>();
  private subscribed = false;

  constructor(private readonly execProvider: () => CordovaExec = resolveExec) {}

  private call<T>(action: string, options?: object): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let exec: CordovaExec;
      try {
        exec = this.execProvider();
      } catch (err) {
        reject(toWS1Error(err));
        return;
      }
      exec(
        (result) => resolve(result as T),
        (error) => reject(toWS1Error(error)),
        SERVICE,
        action,
        options === undefined ? [] : [options],
      );
    });
  }

  private ensureSubscribed(): void {
    if (this.subscribed) return;
    const exec = this.execProvider();
    this.subscribed = true;
    exec(
      (message) => this.dispatch(message as NativeEvent),
      (error) => {
        // The channel is gone (for example, the page was reloaded natively).
        // Allow the next addListener/initialize call to subscribe again.
        this.subscribed = false;
        console.error('[ws1-sdk-hybrid] event channel closed', error);
      },
      SERVICE,
      'subscribeEvents',
      [],
    );
  }

  private dispatch(message: NativeEvent): void {
    if (!message || typeof message.event !== 'string') return;
    const payload = message.data ?? {};
    const set = this.listeners.get(message.event);
    if (set && set.size > 0) {
      for (const listener of [...set]) {
        try {
          listener(payload);
        } catch (err) {
          console.error(`[ws1-sdk-hybrid] listener for '${message.event}' threw`, err);
        }
      }
      return;
    }
    const queue = this.pending.get(message.event) ?? [];
    queue.push(payload);
    if (queue.length > MAX_PENDING_PER_EVENT) queue.shift();
    this.pending.set(message.event, queue);
  }

  async addListener<E extends WS1EventName>(eventName: E, listener: WS1EventListener<E>): Promise<WS1ListenerHandle> {
    if (typeof listener !== 'function') {
      throw new WS1Error(WS1ErrorCode.InvalidArgument, 'listener must be a function');
    }
    let set = this.listeners.get(eventName);
    if (!set) {
      set = new Set();
      this.listeners.set(eventName, set);
    }
    const fn = listener as AnyListener;
    set.add(fn);
    try {
      this.ensureSubscribed();
    } catch (err) {
      set.delete(fn);
      throw toWS1Error(err);
    }
    const queued = this.pending.get(eventName);
    if (queued) {
      this.pending.delete(eventName);
      for (const payload of queued) {
        try {
          fn(payload as WS1EventMap[E]);
        } catch (err) {
          console.error(`[ws1-sdk-hybrid] listener for '${eventName}' threw`, err);
        }
      }
    }
    return {
      remove: async () => {
        this.listeners.get(eventName)?.delete(fn);
      },
    };
  }

  async removeAllListeners(): Promise<void> {
    this.listeners.clear();
  }

  async initialize(): Promise<void> {
    try {
      this.ensureSubscribed();
    } catch (err) {
      throw toWS1Error(err);
    }
    await this.call<void>('initialize');
  }

  getGroupId(): Promise<WS1StringResult> {
    return this.call('getGroupId');
  }
  getUsername(): Promise<WS1StringResult> {
    return this.call('getUsername');
  }
  getServerName(): Promise<WS1StringResult> {
    return this.call('getServerName');
  }
  allowCopyPaste(): Promise<WS1BooleanResult> {
    return this.call('allowCopyPaste');
  }
  allowOffline(): Promise<WS1BooleanResult> {
    return this.call('allowOffline');
  }
  restrictDocumentToApps(): Promise<WS1BooleanResult> {
    return this.call('restrictDocumentToApps');
  }
  getAllowedApplications(): Promise<{ applications: string[] }> {
    return this.call('getAllowedApplications');
  }
  getCustomSettings(): Promise<WS1StringResult> {
    return this.call('getCustomSettings');
  }
  isCompromised(): Promise<WS1BooleanResult> {
    return this.call('isCompromised');
  }
  isCompliant(): Promise<WS1BooleanResult> {
    return this.call('isCompliant');
  }
  isEnrolled(): Promise<WS1BooleanResult> {
    return this.call('isEnrolled');
  }

  async registerPushToken(options: { token: string }): Promise<void> {
    requireString(options?.token, 'token');
    await this.call('registerPushToken', { token: options.token });
  }
  async openFile(options: { path: string }): Promise<void> {
    requireString(options?.path, 'path');
    await this.call('openFile', { path: options.path });
  }
  async loadURL(options: { url: string }): Promise<void> {
    requireString(options?.url, 'url');
    await this.call('loadURL', { url: options.url });
  }
  async encrypt(options: { data: string }): Promise<{ value: string }> {
    requireString(options?.data, 'data', true);
    return this.call('encrypt', { data: options.data });
  }
  async decrypt(options: { data: string }): Promise<{ value: string }> {
    requireString(options?.data, 'data', true);
    return this.call('decrypt', { data: options.data });
  }
  async logout(): Promise<void> {
    await this.call('logout');
  }
  async changePasscode(): Promise<void> {
    await this.call('changePasscode');
  }
  async lockSession(): Promise<void> {
    await this.call('lockSession');
  }
}

function requireString(value: unknown, name: string, allowEmpty = false): void {
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0)) {
    throw new WS1Error(WS1ErrorCode.InvalidArgument, `'${name}' must be a ${allowEmpty ? '' : 'non-empty '}string`);
  }
}

/** Key of the instance shared by every copy of this module in the page. */
const SHARED = Symbol.for('@lucidaquarian/ws1-sdk-hybrid/cordova');

/**
 * The Cordova instance, also exposed as `window.WS1Sdk` by plugin.xml. An app that bundles
 * `@lucidaquarian/ws1-sdk-hybrid/cordova` gets the same instance as the plugin's own module:
 * the native side has a single event channel, which a second instance would take over.
 */
export const WS1Sdk: WS1SdkPlugin = (() => {
  const g = globalThis as unknown as Record<symbol, WS1SdkPlugin | undefined>;
  return (g[SHARED] ??= new CordovaWS1Sdk());
})();

export * from '../definitions';
export { WS1Error } from '../errors';
export { parseCustomSettings } from '../helpers';
