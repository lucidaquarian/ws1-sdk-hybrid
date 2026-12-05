// Entry for the Cordova <js-module>. plugin.xml clobbers window.WS1Sdk with this
// module's export: the plugin instance, plus the helpers and error codes.
import { WS1ErrorCode } from '../definitions';
import { WS1Error } from '../errors';
import { parseCustomSettings } from '../helpers';
import { WS1Sdk } from './index';

const api = Object.assign(WS1Sdk, { WS1Error, WS1ErrorCode, parseCustomSettings });

export default api;
