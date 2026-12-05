import type { WS1SdkPlugin } from './definitions';
import { toWS1Error } from './errors';

const PASS_THROUGH = new Set<PropertyKey>(['addListener', 'removeAllListeners', 'then']);

/**
 * Returns a view of `plugin` whose Promise-returning methods reject with
 * {@link WS1Error} instead of the runtime's own error type, so callers get the
 * same errors on Capacitor and Cordova.
 */
export function withWS1Errors(plugin: WS1SdkPlugin): WS1SdkPlugin {
  return new Proxy(plugin, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function' || PASS_THROUGH.has(prop)) return value;
      return (...args: unknown[]) => {
        try {
          return Promise.resolve(value.apply(target, args)).catch((err: unknown) => {
            throw toWS1Error(err);
          });
        } catch (err) {
          return Promise.reject(toWS1Error(err));
        }
      };
    },
  });
}
