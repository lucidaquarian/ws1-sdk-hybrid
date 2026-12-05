package io.github.lucidaquarian.ws1sdk.cordova;

import io.github.lucidaquarian.ws1sdk.core.WS1Core;
import io.github.lucidaquarian.ws1sdk.core.WS1ErrorCode;
import io.github.lucidaquarian.ws1sdk.core.WS1EventSink;
import io.github.lucidaquarian.ws1sdk.core.WS1Exception;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.apache.cordova.PluginResult;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Map;

/**
 * Cordova adapter (service "WS1Sdk"). Contract with src/cordova/index.ts: each
 * action takes at most one options object, succeeds with a JSON object or no
 * value, and fails with { code, message }. Events go through one persistent
 * "subscribeEvents" callback as { event, data }.
 */
public class WS1SdkCordovaPlugin extends CordovaPlugin {
    private final WS1Core core = WS1Core.getInstance();
    private WS1EventSink sink;

    private interface Op {
        void run() throws WS1Exception, JSONException;
    }

    @Override
    public boolean execute(String action, JSONArray args, CallbackContext cb) {
        JSONObject options = args.optJSONObject(0);
        if (options == null) options = new JSONObject();
        final JSONObject opts = options;

        switch (action) {
            case "subscribeEvents":
                subscribe(cb);
                return true;
            case "initialize":
                core.initialize(new WS1Core.Callback<Void>() {
                    @Override
                    public void onSuccess(Void value) {
                        cb.success();
                    }

                    @Override
                    public void onError(WS1Exception error) {
                        fail(cb, error);
                    }
                });
                return true;
            case "getGroupId":
                return guard(cb, () -> value(cb, core.getGroupId()));
            case "getUsername":
                return guard(cb, () -> value(cb, core.getUsername()));
            case "getServerName":
                return guard(cb, () -> value(cb, core.getServerName()));
            case "allowCopyPaste":
                return guard(cb, () -> value(cb, core.allowCopyPaste()));
            case "allowOffline":
                return guard(cb, () -> value(cb, core.allowOffline()));
            case "restrictDocumentToApps":
                return guard(cb, () -> value(cb, core.restrictDocumentToApps()));
            case "getAllowedApplications":
                return guard(cb, () -> {
                    JSONObject ret = new JSONObject();
                    ret.put("applications", new JSONArray(core.getAllowedApplications()));
                    cb.success(ret);
                });
            case "getCustomSettings":
                return guard(cb, () -> value(cb, core.getCustomSettings()));
            case "isCompromised":
                return guard(cb, () -> value(cb, core.isCompromised()));
            case "isCompliant":
                return guard(cb, () -> value(cb, core.isCompliant()));
            case "isEnrolled":
                return guard(cb, () -> value(cb, core.isEnrolled()));
            case "registerPushToken":
                return guard(cb, () -> {
                    core.registerPushToken(string(opts, "token"));
                    cb.success();
                });
            case "openFile":
                return guard(cb, () -> {
                    core.openFile(cordova.getActivity(), string(opts, "path"));
                    cb.success();
                });
            case "loadURL":
                return guard(cb, () -> {
                    core.loadURL(string(opts, "url"));
                    cb.success();
                });
            case "encrypt":
                return guard(cb, () -> value(cb, core.encrypt(string(opts, "data"))));
            case "decrypt":
                return guard(cb, () -> value(cb, core.decrypt(string(opts, "data"))));
            case "logout":
                return guard(cb, () -> {
                    core.logout();
                    cb.success();
                });
            case "changePasscode":
                return guard(cb, () -> {
                    core.changePasscode();
                    cb.success();
                });
            case "lockSession":
                return guard(cb, () -> {
                    core.lockSession();
                    cb.success();
                });
            default:
                return false;
        }
    }

    private void subscribe(CallbackContext cb) {
        if (sink != null) core.events().detach(sink);
        sink = (eventName, data) -> {
            try {
                JSONObject message = new JSONObject();
                message.put("event", eventName);
                message.put("data", toJSON(data));
                PluginResult result = new PluginResult(PluginResult.Status.OK, message);
                result.setKeepCallback(true);
                cb.sendPluginResult(result);
            } catch (JSONException ignored) {
                // Event names and payloads are built natively; this cannot fail in practice.
            }
        };
        PluginResult noResult = new PluginResult(PluginResult.Status.NO_RESULT);
        noResult.setKeepCallback(true);
        cb.sendPluginResult(noResult);
        core.events().attach(sink);
    }

    @Override
    public void onReset() {
        // The page navigated or reloaded: the JS side will subscribe again.
        if (sink != null) core.events().detach(sink);
        sink = null;
    }

    @Override
    public void onDestroy() {
        onReset();
    }

    /** Runs the action on Cordova's thread pool: most SDK calls are blocking IPC to the Hub app. */
    private boolean guard(CallbackContext cb, Op op) {
        cordova.getThreadPool().execute(() -> {
            try {
                op.run();
            } catch (WS1Exception e) {
                fail(cb, e);
            } catch (JSONException e) {
                fail(cb, new WS1Exception(WS1ErrorCode.SDK_ERROR, "JSON error: " + e.getMessage(), e));
            } catch (RuntimeException e) {
                fail(cb, new WS1Exception(WS1ErrorCode.SDK_ERROR, String.valueOf(e.getMessage()), e));
            }
        });
        return true;
    }

    private static void value(CallbackContext cb, Object value) throws JSONException {
        JSONObject ret = new JSONObject();
        ret.put("value", value == null ? JSONObject.NULL : value);
        cb.success(ret);
    }

    private static String string(JSONObject options, String name) {
        return options.isNull(name) ? null : options.optString(name, null);
    }

    private static JSONObject toJSON(Map<String, Object> data) throws JSONException {
        JSONObject out = new JSONObject();
        for (Map.Entry<String, Object> e : data.entrySet()) out.put(e.getKey(), e.getValue());
        return out;
    }

    private static void fail(CallbackContext cb, WS1Exception e) {
        JSONObject err = new JSONObject();
        try {
            err.put("code", e.getCode().name());
            err.put("message", e.getMessage());
        } catch (JSONException ignored) {
            // Both values are plain strings.
        }
        cb.error(err);
    }
}
