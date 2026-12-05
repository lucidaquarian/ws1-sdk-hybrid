import { registerPlugin } from '@capacitor/core';

import type { WS1SdkPlugin } from './definitions';
import { installAirwatchCompat as install } from './compat/airwatch';
import type { AirwatchCompat } from './compat/airwatch';
import { withWS1Errors } from './wrap';

const WS1SdkNative = registerPlugin<WS1SdkPlugin>('WS1Sdk', {
  web: () => import('./web').then((m) => new m.WS1SdkWeb()),
});

/** Capacitor entry point. */
export const WS1Sdk: WS1SdkPlugin = withWS1Errors(WS1SdkNative);

export * from './definitions';
export { WS1Error } from './errors';
export { parseCustomSettings } from './helpers';
export type { AirwatchCompat, AirwatchEventListener } from './compat/airwatch';

/**
 * Installs the ws1-sdk-cordova-plugin compatible API at `window.plugins.airwatch`
 * for apps migrating from that plugin.
 */
export function installAirwatchCompat(): AirwatchCompat {
  return install(WS1Sdk);
}
