package io.github.lucidaquarian.ws1sdk.sdk;

import com.airwatch.sdk.context.SDKContext;
import com.airwatch.sdk.context.SDKContextManager;

import io.github.lucidaquarian.ws1sdk.core.WS1Core;

/** Tracks the SDK context state: CONFIGURED means the login and settings flow has finished. */
final class SdkState {
    private static boolean watching;

    private SdkState() {}

    static boolean isConfigured() {
        SDKContext ctx = SDKContextManager.getSDKContext();
        return ctx != null && ctx.getCurrentState() == SDKContext.State.CONFIGURED;
    }

    /** Reports readiness to the core as soon as the SDK reaches CONFIGURED. */
    static synchronized void watch(WS1Core core) {
        if (watching) return;
        SDKContext ctx = SDKContextManager.getSDKContext();
        if (ctx == null || ctx.getStateManager() == null) return;
        watching = true;
        ctx.getStateManager().registerListener((SDKContext.State.StateChangeListener) state -> {
            if (state == SDKContext.State.CONFIGURED) core.notifyReady();
        });
        if (isConfigured()) core.notifyReady();
    }
}
