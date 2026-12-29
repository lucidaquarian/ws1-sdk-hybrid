package io.github.lucidaquarian.ws1sdk.core;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Delivers SDK events to the active sink. Events emitted while no sink is
 * attached (for example, initSuccess before JavaScript subscribed) are kept, as
 * {@link WS1PendingEvents} keeps them, and flushed in order when a sink
 * attaches. Pure Java, so it is unit-testable off-device.
 */
public final class WS1EventHub {
    public static final int MAX_PENDING_PER_EVENT = WS1PendingEvents.MAX_PER_EVENT;

    private final WS1PendingEvents pending = new WS1PendingEvents();
    private WS1EventSink sink;

    /**
     * Attaches a sink (replacing any previous one) and flushes buffered events to it. Events
     * are delivered while holding the hub's monitor, so an event emitted on another thread
     * during the flush cannot overtake older buffered ones. Sinks must not block.
     */
    public synchronized void attach(WS1EventSink newSink) {
        sink = newSink;
        if (newSink == null) return;
        for (WS1PendingEvents.Event e : pending.takeAll()) newSink.onEvent(e.name, e.data);
    }

    /** Detaches the sink if it is still the active one. */
    public synchronized void detach(WS1EventSink oldSink) {
        if (sink == oldSink) sink = null;
    }

    public void emit(String eventName) {
        emit(eventName, Collections.<String, Object>emptyMap());
    }

    public void emit(String eventName, Map<String, Object> data) {
        Map<String, Object> copy = data == null
                ? Collections.<String, Object>emptyMap()
                : Collections.unmodifiableMap(new LinkedHashMap<>(data));
        synchronized (this) {
            WS1EventSink target = sink;
            if (target == null) {
                pending.add(eventName, copy);
                return;
            }
            target.onEvent(eventName, copy);
        }
    }
}
