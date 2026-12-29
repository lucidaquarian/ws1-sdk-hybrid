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
import io.github.lucidaquarian.ws1sdk.core.WS1PendingEvents;

import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Capacitor adapter. Method names match WS1SdkPlugin in src/definitions.ts. */
@CapacitorPlugin(name = "WS1Sdk")
public class WS1SdkPlugin extends Plugin {
    /**
     * Runs the SDK calls. Most of them are blocking IPC to the Hub app, and Capacitor runs the
     * methods of every plugin on one shared thread, which they must not hold up.
     */
    private static final ExecutorService CALLS = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "ws1-sdk-hybrid-call");
        t.setDaemon(true);
        return t;
    });

    private final WS1Core core = WS1Core.getInstance();
    /** Events for which JavaScript has no listener yet. Used on Capacitor's plugin thread only. */
    private final WS1PendingEvents pending = new WS1PendingEvents();
    private WS1EventSink sink;

    private interface Op {
        void run() throws WS1Exception;
    }

    @Override
    public void load() {
        // Events come from several threads; Capacitor's listener lists are used on its plugin
        // thread, so they are delivered there.
        sink = (eventName, data) -> getBridge().execute(() -> deliver(eventName, data));
        core.events().attach(sink);
    }

    /**
     * Sends an event to the JavaScript listeners, or keeps it until the first listener for it
     * is added (not Capacitor's retainUntilConsumed, which keeps every event without limit and
     * would replay a lock that an unlock has since made stale).
     */
    private void deliver(String eventName, Map<String, Object> data) {
        if (hasListeners(eventName)) {
            pending.supersede(eventName);
            notifyListeners(eventName, toJS(data), false);
        } else {
            pending.add(eventName, data);
        }
    }

    @Override
    @PluginMethod(returnType = PluginMethod.RETURN_NONE)
    public void addListener(PluginCall call) {
        super.addListener(call);
        String eventName = call.getString("eventName");
        if (eventName == null) return;
        for (WS1PendingEvents.Event e : pending.take(eventName)) notifyListeners(eventName, toJS(e.data), false);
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

    /** Runs a call on {@link #CALLS} and rejects it with the error it throws. */
    private static void guard(PluginCall call, Op op) {
        CALLS.execute(() -> {
            try {
                op.run();
            } catch (WS1Exception e) {
                reject(call, e);
            } catch (RuntimeException e) {
                reject(call, new WS1Exception(WS1ErrorCode.SDK_ERROR, String.valueOf(e.getMessage()), e));
            }
        });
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
