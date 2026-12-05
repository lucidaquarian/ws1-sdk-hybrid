import { describe, expect, it, vi } from 'vitest';

import { ALL_EVENTS, createAirwatchCompat, installAirwatchCompat } from '../compat/airwatch';
import { WS1ErrorCode, type WS1SdkPlugin } from '../definitions';
import { WS1Error } from '../errors';

const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeSdk(overrides: Partial<Record<keyof WS1SdkPlugin, unknown>> = {}) {
  const listeners = new Map<string, (d: unknown) => void>();
  const sdk = {
    initialize: vi.fn().mockResolvedValue(undefined),
    getGroupId: vi.fn().mockResolvedValue({ value: 'grp' }),
    getUsername: vi.fn().mockResolvedValue({ value: 'alice' }),
    getServerName: vi.fn().mockResolvedValue({ value: 'uem.example.com' }),
    allowCopyPaste: vi.fn().mockResolvedValue({ value: false }),
    allowOffline: vi.fn().mockResolvedValue({ value: true }),
    restrictDocumentToApps: vi.fn().mockResolvedValue({ value: true }),
    getAllowedApplications: vi.fn().mockResolvedValue({ applications: ['com.a', 'com.b'] }),
    getCustomSettings: vi.fn().mockResolvedValue({ value: '{"x":1}' }),
    isCompromised: vi.fn().mockResolvedValue({ value: false }),
    isCompliant: vi.fn().mockResolvedValue({ value: true }),
    isEnrolled: vi.fn(),
    registerPushToken: vi.fn().mockResolvedValue(undefined),
    openFile: vi.fn().mockResolvedValue(undefined),
    loadURL: vi.fn().mockResolvedValue(undefined),
    encrypt: vi.fn(),
    decrypt: vi.fn(),
    logout: vi.fn(),
    changePasscode: vi.fn(),
    lockSession: vi.fn(),
    addListener: vi.fn(async (name: string, fn: (d: unknown) => void) => {
      listeners.set(name, fn);
      return { remove: async () => void listeners.delete(name) };
    }),
    removeAllListeners: vi.fn(),
    ...overrides,
  };
  return { sdk: sdk as unknown as WS1SdkPlugin, raw: sdk, emit: (n: string, d?: unknown) => listeners.get(n)?.(d) };
}

describe('airwatch compatibility layer', () => {
  it('maps the callback getters onto the Promise API', async () => {
    const { sdk } = fakeSdk();
    const aw = createAirwatchCompat(sdk);
    const got: unknown[] = [];
    aw.groupId((v) => got.push(v));
    aw.username((v) => got.push(v));
    aw.serverName((v) => got.push(v));
    aw.allowCopyPaste((v) => got.push(v));
    aw.allowOffline((v) => got.push(v));
    aw.restrictDocumentToApps((v) => got.push(v));
    aw.allowedApplications((v) => got.push(v));
    aw.customSettings((v) => got.push(v));
    aw.isCompromised((v) => got.push(v));
    aw.isCompliant((v) => got.push(v));
    await flush();
    expect(got).toEqual([
      'grp',
      'alice',
      'uem.example.com',
      false,
      true,
      true,
      ['com.a', 'com.b'],
      '{"x":1}',
      false,
      true,
    ]);
  });

  it('passes the error message to the failure callback, exactly once', async () => {
    const { sdk } = fakeSdk({
      getGroupId: vi.fn().mockRejectedValue(new WS1Error(WS1ErrorCode.NotInitialized, 'not ready')),
    });
    const aw = createAirwatchCompat(sdk);
    const ok = vi.fn();
    const fail = vi.fn();
    aw.groupId(ok, fail);
    await flush();
    expect(ok).not.toHaveBeenCalled();
    expect(fail).toHaveBeenCalledExactlyOnceWith('not ready');
  });

  it('keeps the upstream openFile codes', async () => {
    const notFound = fakeSdk({
      openFile: vi.fn().mockRejectedValue({ code: 'FILE_NOT_FOUND', message: 'x' }),
    });
    const fail = vi.fn();
    createAirwatchCompat(notFound.sdk).openFile('/nope', undefined, fail);
    createAirwatchCompat(notFound.sdk).openFile('', undefined, fail);
    await flush();
    expect(fail.mock.calls).toEqual([[1], [2]]);

    const ok = fakeSdk();
    const success = vi.fn();
    createAirwatchCompat(ok.sdk).openFile('/a.pdf', success);
    await flush();
    expect(success).toHaveBeenCalledWith(0);
    expect(ok.raw.openFile).toHaveBeenCalledWith({ path: '/a.pdf' });
  });

  it('registerPushNotificationToken and loadURL forward their arguments', async () => {
    const { sdk, raw } = fakeSdk();
    const aw = createAirwatchCompat(sdk);
    const s = vi.fn();
    aw.registerPushNotificationToken('tok', s);
    aw.loadURL('https://intranet', s);
    await flush();
    expect(raw.registerPushToken).toHaveBeenCalledWith({ token: 'tok' });
    expect(raw.loadURL).toHaveBeenCalledWith({ url: 'https://intranet' });
    expect(s.mock.calls).toEqual([[true], [undefined]]);
  });

  it('setSDKEventListener subscribes to every event once, then starts the SDK', async () => {
    const { sdk, raw, emit } = fakeSdk();
    const aw = createAirwatchCompat(sdk);
    const first = vi.fn();
    const second = vi.fn();
    aw.setSDKEventListener(first);
    await flush();
    expect(raw.addListener).toHaveBeenCalledTimes(ALL_EVENTS.length);
    expect(raw.initialize).toHaveBeenCalledTimes(1);
    emit('initSuccess', {});
    emit('stopNetworkActivity', { status: 2 });
    expect(first.mock.calls).toEqual([
      ['initSuccess', {}],
      ['stopNetworkActivity', { status: 2 }],
    ]);
    // Replacing the listener does not subscribe again.
    aw.setSDKEventListener(second);
    await flush();
    expect(raw.addListener).toHaveBeenCalledTimes(ALL_EVENTS.length);
    emit('lock');
    expect(second).toHaveBeenCalledWith('lock', {});
    expect(first).toHaveBeenCalledTimes(2);
  });

  it('supports the usual upstream pattern: username from the initSuccess event', async () => {
    const { sdk, emit } = fakeSdk();
    const aw = createAirwatchCompat(sdk);
    const names: unknown[] = [];
    aw.setSDKEventListener((event) => {
      if (event === 'initSuccess')
        aw.username(
          (name) => names.push(name),
          (err) => names.push(`error: ${err}`),
        );
    });
    await flush();
    emit('initSuccess', {});
    await flush();
    expect(names).toEqual(['alice']);
  });

  it('does not surface an initialize rejection (initFailure arrives as an event)', async () => {
    const { sdk } = fakeSdk({ initialize: vi.fn().mockRejectedValue(new Error('not enrolled')) });
    const aw = createAirwatchCompat(sdk);
    aw.setSDKEventListener(() => {});
    await flush();
    await flush();
  });

  it('setLoadURLEventListener reports a loadURL failure as a loadFailure event', async () => {
    const { sdk } = fakeSdk({
      loadURL: vi.fn().mockRejectedValue({ code: 'UNSUPPORTED_PLATFORM', message: 'iOS only' }),
    });
    const aw = createAirwatchCompat(sdk);
    const fn = vi.fn();
    aw.setLoadURLEventListener(fn, 'https://x');
    await flush();
    await flush();
    expect(fn).toHaveBeenCalledWith('loadFailure', { error: 'iOS only' });
  });

  it('installAirwatchCompat puts the API on window.plugins.airwatch', () => {
    const { sdk } = fakeSdk();
    const g = globalThis as { plugins?: Record<string, unknown> };
    const before = g.plugins;
    g.plugins = { other: 1 };
    const aw = installAirwatchCompat(sdk);
    expect(g.plugins.airwatch).toBe(aw);
    expect(g.plugins.other).toBe(1);
    g.plugins = before;
  });
});
