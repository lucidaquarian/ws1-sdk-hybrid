package io.github.lucidaquarian.ws1sdk.core;

import java.util.Map;

/** Receives SDK events; implemented by the Capacitor and Cordova adapters. */
public interface WS1EventSink {
    void onEvent(String eventName, Map<String, Object> data);
}
