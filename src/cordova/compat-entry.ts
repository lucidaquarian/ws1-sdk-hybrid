// Cordova <js-module> that installs the ws1-sdk-cordova-plugin compatible API at
// window.plugins.airwatch (plugin.xml <clobbers target="plugins.airwatch"/>).
// It reuses the main WS1Sdk module through cordova's module system, so there is
// exactly one native event subscription.
import { createAirwatchCompat } from '../compat/airwatch';
import type { WS1SdkPlugin } from '../definitions';

// Provided by the cordova.define() wrapper around every <js-module>.
declare const require: (id: string) => unknown;

export default createAirwatchCompat(require('@lucidaquarian/ws1-sdk-hybrid.WS1Sdk') as WS1SdkPlugin);
