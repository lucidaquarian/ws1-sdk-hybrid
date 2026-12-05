package io.github.lucidaquarian.ws1sdk.capacitor;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import io.github.lucidaquarian.ws1sdk.core.WS1Core;
import io.github.lucidaquarian.ws1sdk.core.WS1ErrorCode;
import io.github.lucidaquarian.ws1sdk.core.WS1EventSink;
import io.github.lucidaquarian.ws1sdk.core.WS1Exception;

import java.util.Map;

/** Capacitor adapter. Method names match WS1SdkPlugin in src/definitions.ts. */
@CapacitorPlugin(name = "WS1Sdk")
public class WS1SdkPlugin extends Plugin {
    private final WS1Core core = WS1Core.getInstance();
    private WS1EventSink sink;

    private interface Op {
        void run() throws WS1Exception;
    }

    @Override
    public void load() {
        // retainUntilConsumed=true: Capacitor keeps events until a JS listener is added.
        sink = (eventName, data) -> notifyListeners(eventName, toJS(data), true);
        core.events().attach(sink);
    }

    @Override
    protected void handleOnDestroy() {
        core.events().detach(sink);
    }

    private static JSObject toJS(Map<String, Object> data) {
        JSObject out = new JSObject();
        for (Map.Entry<String, Object> e : data.entrySet()) out.put(e.getKey(), e.getValue());
        return out;
    }

    private static void reject(PluginCall call, WS1Exception e) {
        call.reject(e.getMessage(), e.getCode().name(), e);
    }

    private static void guard(PluginCall call, Op op) {
        try {
            op.run();
        } catch (WS1Exception e) {
            reject(call, e);
        } catch (RuntimeException e) {
            reject(call, new WS1Exception(WS1ErrorCode.SDK_ERROR, String.valueOf(e.getMessage()), e));
        }
    }

    private static void resolveValue(PluginCall call, Object value) {
        JSObject ret = new JSObject();
        ret.put("value", value == null ? JSObject.NULL : value);
        call.resolve(ret);
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        core.initialize(new WS1Core.Callback<Void>() {
            @Override
            public void onSuccess(Void value) {
                call.resolve();
            }

            @Override
            public void onError(WS1Exception error) {
                reject(call, error);
            }
        });
    }

    @PluginMethod
    public void getGroupId(PluginCall call) {
        guard(call, () -> resolveValue(call, core.getGroupId()));
    }

    @PluginMethod
    public void getUsername(PluginCall call) {
        guard(call, () -> resolveValue(call, core.getUsername()));
    }

    @PluginMethod
    public void getServerName(PluginCall call) {
        guard(call, () -> resolveValue(call, core.getServerName()));
    }

    @PluginMethod
    public void allowCopyPaste(PluginCall call) {
        guard(call, () -> resolveValue(call, core.allowCopyPaste()));
    }

    @PluginMethod
    public void allowOffline(PluginCall call) {
        guard(call, () -> resolveValue(call, core.allowOffline()));
    }

    @PluginMethod
    public void restrictDocumentToApps(PluginCall call) {
        guard(call, () -> resolveValue(call, core.restrictDocumentToApps()));
    }

    @PluginMethod
    public void getAllowedApplications(PluginCall call) {
        guard(call, () -> {
            JSObject ret = new JSObject();
            ret.put("applications", new JSArray(core.getAllowedApplications()));
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void getCustomSettings(PluginCall call) {
        guard(call, () -> resolveValue(call, core.getCustomSettings()));
    }

    @PluginMethod
    public void isCompromised(PluginCall call) {
        guard(call, () -> resolveValue(call, core.isCompromised()));
    }

    @PluginMethod
    public void isCompliant(PluginCall call) {
        guard(call, () -> resolveValue(call, core.isCompliant()));
    }

    @PluginMethod
    public void isEnrolled(PluginCall call) {
        guard(call, () -> resolveValue(call, core.isEnrolled()));
    }

    @PluginMethod
    public void registerPushToken(PluginCall call) {
        guard(call, () -> {
            core.registerPushToken(call.getString("token"));
            call.resolve();
        });
    }

    @PluginMethod
    public void openFile(PluginCall call) {
        guard(call, () -> {
            core.openFile(getActivity(), call.getString("path"));
            call.resolve();
        });
    }

    @PluginMethod
    public void loadURL(PluginCall call) {
        guard(call, () -> {
            core.loadURL(call.getString("url"));
            call.resolve();
        });
    }

    @PluginMethod
    public void encrypt(PluginCall call) {
        guard(call, () -> resolveValue(call, core.encrypt(call.getString("data"))));
    }

    @PluginMethod
    public void decrypt(PluginCall call) {
        guard(call, () -> resolveValue(call, core.decrypt(call.getString("data"))));
    }

    @PluginMethod
    public void logout(PluginCall call) {
        guard(call, () -> {
            core.logout();
            call.resolve();
        });
    }

    @PluginMethod
    public void changePasscode(PluginCall call) {
        guard(call, () -> {
            core.changePasscode();
            call.resolve();
        });
    }

    @PluginMethod
    public void lockSession(PluginCall call) {
        guard(call, () -> {
            core.lockSession();
            call.resolve();
        });
    }
}
