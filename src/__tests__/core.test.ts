import { describe, expect, it } from 'vitest';

import { WS1ErrorCode, type WS1SdkPlugin } from '../definitions';
import { WS1Error, toWS1Error } from '../errors';
import { parseCustomSettings } from '../helpers';
import { WS1SdkWeb } from '../web';
import { withWS1Errors } from '../wrap';

describe('parseCustomSettings', () => {
  it('parses JSON and returns null for empty or non-JSON text', () => {
    expect(parseCustomSettings('{"a":1}')).toEqual({ a: 1 });
    expect(parseCustomSettings('  [1,2] ')).toEqual([1, 2]);
    expect(parseCustomSettings('')).toBeNull();
    expect(parseCustomSettings('   ')).toBeNull();
    expect(parseCustomSettings(null)).toBeNull();
    expect(parseCustomSettings(undefined)).toBeNull();
    expect(parseCustomSettings('key=value')).toBeNull();
  });
});

describe('toWS1Error', () => {
  it('keeps known codes, defaults the rest', () => {
    expect(toWS1Error({ code: 'NOT_INITIALIZED', message: 'm' })).toMatchObject({
      code: WS1ErrorCode.NotInitialized,
      message: 'm',
    });
    expect(toWS1Error({ code: 42 })).toMatchObject({ code: WS1ErrorCode.SdkError });
    expect(toWS1Error(undefined)).toMatchObject({ code: WS1ErrorCode.SdkError });
    const e = new WS1Error(WS1ErrorCode.Unavailable, 'x');
    expect(toWS1Error(e)).toBe(e);
  });
});

describe('withWS1Errors (Capacitor wrapper)', () => {
  it('converts rejections with a Capacitor-style { code, message } into WS1Error', async () => {
    const fake = {
      getGroupId: () => Promise.reject(Object.assign(new Error('nope'), { code: 'NOT_INITIALIZED' })),
      isEnrolled: () => Promise.resolve({ value: true }),
      getUsername: () => {
        throw new Error('sync throw');
      },
      addListener: () => 'handle',
    } as unknown as WS1SdkPlugin;
    const sdk = withWS1Errors(fake);
    await expect(sdk.getGroupId()).rejects.toMatchObject({ name: 'WS1Error', code: WS1ErrorCode.NotInitialized });
    await expect(sdk.isEnrolled()).resolves.toEqual({ value: true });
    await expect(sdk.getUsername()).rejects.toMatchObject({ code: WS1ErrorCode.SdkError, message: 'sync throw' });
    expect(sdk.addListener('lock', () => {})).toBe('handle');
  });
});

describe('WS1SdkWeb', () => {
  it('rejects every method with UNAVAILABLE', async () => {
    const web = new WS1SdkWeb();
    await expect(web.initialize()).rejects.toMatchObject({ code: WS1ErrorCode.Unavailable });
    await expect(web.openFile({ path: '/x' })).rejects.toBeInstanceOf(WS1Error);
  });
});
