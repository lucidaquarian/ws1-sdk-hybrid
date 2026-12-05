package io.github.lucidaquarian.ws1sdk.core;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Delivers SDK events to the active sink. Events emitted while no sink is
 * attached (for example, initSuccess before JavaScript subscribed) are kept,
 * at most {@link #MAX_PENDING_PER_EVENT} per event name, and flushed in order
 * when a sink attaches. Pure Java, so it is unit-testable off-device.
 */
public final class WS1EventHub {
    public static final int MAX_PENDING_PER_EVENT = 20;

    private static final class Pending {
        final String name;
        final Map<String, Object> data;

        Pending(String name, Map<String, Object> data) {
            this.name = name;
            this.data = data;
        }
    }

    private final Deque<Pending> pending = new ArrayDeque<>();
    private final Map<String, Integer> pendingCounts = new HashMap<>();
    private WS1EventSink sink;

    /**
     * Attaches a sink (replacing any previous one) and flushes buffered events to it. Events
     * are delivered while holding the hub's monitor, so an event emitted on another thread
     * during the flush cannot overtake older buffered ones. Sinks must not block.
     */
    public synchronized void attach(WS1EventSink newSink) {
        sink = newSink;
        if (newSink == null) return;
        List<Pending> flush = new ArrayList<>(pending);
        pending.clear();
        pendingCounts.clear();
        for (Pending p : flush) newSink.onEvent(p.name, p.data);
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
                int count = pendingCounts.containsKey(eventName) ? pendingCounts.get(eventName) : 0;
                if (count >= MAX_PENDING_PER_EVENT) {
                    // Drop the oldest pending event with this name.
                    for (java.util.Iterator<Pending> it = pending.iterator(); it.hasNext(); ) {
                        if (it.next().name.equals(eventName)) {
                            it.remove();
                            count--;
                            break;
                        }
                    }
                }
                pending.addLast(new Pending(eventName, copy));
                pendingCounts.put(eventName, count + 1);
                return;
            }
            target.onEvent(eventName, copy);
        }
    }
}
