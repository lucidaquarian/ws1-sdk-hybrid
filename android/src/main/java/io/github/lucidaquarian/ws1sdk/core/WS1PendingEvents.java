package io.github.lucidaquarian.ws1sdk.core;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;

/**
 * Events waiting for a listener, in order. Keeps at most {@link #MAX_PER_EVENT} per event
 * name (dropping the oldest), and drops the waiting copies of an event when its opposite is
 * added: a listener added after a lock and an unlock must not receive the stale lock.
 * Not thread-safe: callers synchronize. Pure Java, so it is unit-testable off-device.
 */
public final class WS1PendingEvents {
    public static final int MAX_PER_EVENT = 20;

    private static final Map<String, String> OPPOSITES = new HashMap<>();

    static {
        OPPOSITES.put("lock", "unlock");
        OPPOSITES.put("unlock", "lock");
        OPPOSITES.put("stopNetworkActivity", "resumeNetworkActivity");
        OPPOSITES.put("resumeNetworkActivity", "stopNetworkActivity");
        OPPOSITES.put("initSuccess", "initFailure");
        OPPOSITES.put("initFailure", "initSuccess");
    }

    /** An event and its payload. */
    public static final class Event {
        public final String name;
        public final Map<String, Object> data;

        Event(String name, Map<String, Object> data) {
            this.name = name;
            this.data = data;
        }
    }

    private final LinkedList<Event> events = new LinkedList<>();

    /** Drops the waiting copies of the opposite of this event, which it makes stale. */
    public void supersede(String name) {
        String opposite = OPPOSITES.get(name);
        if (opposite == null) return;
        for (Iterator<Event> it = events.iterator(); it.hasNext(); ) {
            if (it.next().name.equals(opposite)) it.remove();
        }
    }

    public void add(String name, Map<String, Object> data) {
        supersede(name);
        int count = 0;
        for (Event e : events) {
            if (e.name.equals(name)) count++;
        }
        for (Iterator<Event> it = events.iterator(); count >= MAX_PER_EVENT && it.hasNext(); ) {
            if (it.next().name.equals(name)) {
                it.remove();
                count--;
            }
        }
        events.addLast(new Event(name, data == null ? Collections.<String, Object>emptyMap() : data));
    }

    /** Removes and returns every waiting event, in order. */
    public List<Event> takeAll() {
        List<Event> out = new ArrayList<>(events);
        events.clear();
        return out;
    }

    /** Removes and returns the waiting events with this name, in order. */
    public List<Event> take(String name) {
        List<Event> out = new ArrayList<>();
        for (Iterator<Event> it = events.iterator(); it.hasNext(); ) {
            Event e = it.next();
            if (e.name.equals(name)) {
                out.add(e);
                it.remove();
            }
        }
        return out;
    }
}
