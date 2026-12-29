import { describe, expect, it, vi } from 'vitest';

import { CordovaWS1Sdk, SERVICE, type CordovaExec } from '../cordova/index';
import { WS1ErrorCode } from '../definitions';
import { WS1Error } from '../errors';

type Call = { success: (r?: unknown) => void; failure: (e?: unknown) => void; action: string; args: unknown[] };

function fakeExec() {
  const calls: Call[] = [];
  const exec: CordovaExec = (success, failure, service, action, args = []) => {
    expect(service).toBe(SERVICE);
    calls.push({ success, failure, action, args });
  };
  const last = (action: string) => {
    const c = [...calls].reverse().find((x) => x.action === action);
    if (!c) throw new Error(`no call for ${action}`);
    return c;
  };
  return { exec, calls, last };
}

describe('CordovaWS1Sdk calls', () => {
  it('passes the action and a single options object, and resolves with the native result', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    const p = sdk.getGroupId();
    expect(f.last('getGroupId').args).toEqual([]);
    f.last('getGroupId').success({ value: 'grp' });
    await expect(p).resolves.toEqual({ value: 'grp' });

    const p2 = sdk.openFile({ path: '/a.pdf' });
    expect(f.last('openFile').args).toEqual([{ path: '/a.pdf' }]);
    f.last('openFile').success();
    await expect(p2).resolves.toBeUndefined();
  });

  it('maps native { code, message } failures to WS1Error', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    const p = sdk.openFile({ path: '/missing' });
    f.last('openFile').failure({ code: 'FILE_NOT_FOUND', message: 'nope' });
    await expect(p).rejects.toMatchObject({ name: 'WS1Error', code: WS1ErrorCode.FileNotFound, message: 'nope' });
  });

  it('maps unknown codes and bare strings to SDK_ERROR', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    const p1 = sdk.isEnrolled();
    f.last('isEnrolled').failure({ code: 'WEIRD', message: 'x' });
    await expect(p1).rejects.toMatchObject({ code: WS1ErrorCode.SdkError, message: 'x' });
    const p2 = sdk.isCompliant();
    f.last('isCompliant').failure('Invalid action');
    await expect(p2).rejects.toMatchObject({ code: WS1ErrorCode.SdkError, message: 'Invalid action' });
  });

  it('validates arguments before calling native', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    await expect(sdk.registerPushToken({ token: '' })).rejects.toMatchObject({ code: WS1ErrorCode.InvalidArgument });
    await expect(sdk.openFile({} as { path: string })).rejects.toBeInstanceOf(WS1Error);
    await expect(sdk.loadURL(undefined as unknown as { url: string })).rejects.toMatchObject({
      code: WS1ErrorCode.InvalidArgument,
    });
    expect(f.calls).toHaveLength(0);
    // encrypt allows an empty string
    const p = sdk.encrypt({ data: '' });
    f.last('encrypt').success({ value: 'AA==' });
    await expect(p).resolves.toEqual({ value: 'AA==' });
  });

  it('rejects with UNAVAILABLE when cordova is missing', async () => {
    const sdk = new CordovaWS1Sdk();
    await expect(sdk.getUsername()).rejects.toMatchObject({ code: WS1ErrorCode.Unavailable });
    await expect(sdk.addListener('lock', () => {})).rejects.toMatchObject({ code: WS1ErrorCode.Unavailable });
  });
});

describe('CordovaWS1Sdk events', () => {
  it('subscribes once and dispatches events to listeners of that name', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    const lock = vi.fn();
    const unlock = vi.fn();
    await sdk.addListener('lock', lock);
    await sdk.addListener('unlock', unlock);
    expect(f.calls.filter((c) => c.action === 'subscribeEvents')).toHaveLength(1);

    const channel = f.last('subscribeEvents');
    channel.success({ event: 'lock', data: null });
    channel.success({ event: 'stopNetworkActivity', data: { status: 3 } });
    expect(lock).toHaveBeenCalledWith({});
    expect(unlock).not.toHaveBeenCalled();
  });

  it('buffers events that arrive before a listener exists and flushes them to the first listener', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    const init = sdk.initialize();
    const channel = f.last('subscribeEvents');
    channel.success({ event: 'initSuccess' });
    f.last('initialize').success();
    await init;

    const first = vi.fn();
    const second = vi.fn();
    await sdk.addListener('initSuccess', first);
    await sdk.addListener('initSuccess', second);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('keeps at most 20 pending events per name', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    await sdk.addListener('lock', () => {});
    const channel = f.last('subscribeEvents');
    for (let i = 0; i < 25; i++) channel.success({ event: 'stopNetworkActivity', data: { status: i } });
    const got: number[] = [];
    await sdk.addListener('stopNetworkActivity', (e) => got.push(e.status));
    expect(got).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]);
  });

  it('removes listeners through the handle and removeAllListeners', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    const a = vi.fn();
    const b = vi.fn();
    const handle = await sdk.addListener('wipe', a);
    await sdk.addListener('lock', b);
    const channel = f.last('subscribeEvents');
    await handle.remove();
    channel.success({ event: 'wipe' });
    expect(a).not.toHaveBeenCalled();
    await sdk.removeAllListeners();
    channel.success({ event: 'lock' });
    expect(b).not.toHaveBeenCalled();
  });

  it('isolates a throwing listener from the others', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ok = vi.fn();
    await sdk.addListener('lock', () => {
      throw new Error('boom');
    });
    await sdk.addListener('lock', ok);
    f.last('subscribeEvents').success({ event: 'lock' });
    expect(ok).toHaveBeenCalled();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it('resubscribes after the channel fails', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await sdk.addListener('lock', () => {});
    f.last('subscribeEvents').failure('gone');
    await sdk.addListener('unlock', () => {});
    expect(f.calls.filter((c) => c.action === 'subscribeEvents')).toHaveLength(2);
    err.mockRestore();
  });

  it('initialize rejects with the native error', async () => {
    const f = fakeExec();
    const sdk = new CordovaWS1Sdk(() => f.exec);
    const p = sdk.initialize();
    f.last('initialize').failure({ code: 'SDK_ERROR', message: 'not enrolled' });
    await expect(p).rejects.toMatchObject({ code: WS1ErrorCode.SdkError, message: 'not enrolled' });
  });
});

describe('shared instance', () => {
  it('gives every copy of the module the same WS1Sdk, and WS1Error works across copies', async () => {
    const a = await import('../cordova/index');
    vi.resetModules();
    const b = await import('../cordova/index');
    const errorsB = await import('../errors');
    expect(errorsB.WS1Error).not.toBe(WS1Error);
    expect(b.WS1Sdk).toBe(a.WS1Sdk);
    expect(new errorsB.WS1Error(WS1ErrorCode.SdkError, 'x')).toBeInstanceOf(WS1Error);
    expect(new WS1Error(WS1ErrorCode.SdkError, 'x')).toBeInstanceOf(errorsB.WS1Error);
    expect({ code: 'SDK_ERROR', message: 'x' }).not.toBeInstanceOf(WS1Error);
  });
});
