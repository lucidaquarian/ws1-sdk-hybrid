import { WS1ErrorCode } from './definitions';

const KNOWN_CODES = new Set<string>(Object.values(WS1ErrorCode));

const BRAND = Symbol.for('@lucidaquarian/ws1-sdk-hybrid/WS1Error');

/** Error type used to reject calls; `code` is one of {@link WS1ErrorCode}. */
export class WS1Error extends Error {
  readonly code: WS1ErrorCode;

  constructor(code: WS1ErrorCode, message: string) {
    super(message);
    this.name = 'WS1Error';
    this.code = code;
    Object.defineProperty(this, BRAND, { value: true });
  }

  /**
   * `instanceof WS1Error` also holds for errors made by another copy of this package in the
   * page (for example the Cordova plugin's own module and the app's bundled import).
   */
  static [Symbol.hasInstance](value: unknown): boolean {
    return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[BRAND] === true;
  }
}

/**
 * Converts whatever a native layer rejected with into a {@link WS1Error}.
 * Native code sends `{ code, message }`; anything else becomes `SDK_ERROR`.
 */
export function toWS1Error(raw: unknown): WS1Error {
  if (raw instanceof WS1Error) return raw;
  if (raw && typeof raw === 'object') {
    const { code, message } = raw as { code?: unknown; message?: unknown };
    const text = typeof message === 'string' ? message : 'Workspace ONE SDK error';
    if (typeof code === 'string' && KNOWN_CODES.has(code)) {
      return new WS1Error(code as WS1ErrorCode, text);
    }
    return new WS1Error(WS1ErrorCode.SdkError, text);
  }
  if (typeof raw === 'string' && raw.length > 0) return new WS1Error(WS1ErrorCode.SdkError, raw);
  return new WS1Error(WS1ErrorCode.SdkError, 'Workspace ONE SDK error');
}
