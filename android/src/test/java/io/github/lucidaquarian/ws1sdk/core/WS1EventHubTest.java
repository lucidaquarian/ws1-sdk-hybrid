package io.github.lucidaquarian.ws1sdk.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.junit.Test;

public class WS1EventHubTest {
    private static final class Recorder implements WS1EventSink {
        final List<String> events = new ArrayList<>();

        @Override
        public void onEvent(String eventName, Map<String, Object> data) {
            events.add(eventName + data);
        }
    }

    @Test
    public void buffersUntilASinkAttachesThenFlushesInOrder() {
        WS1EventHub hub = new WS1EventHub();
        hub.emit("initSuccess");
        hub.emit("lock", Collections.<String, Object>singletonMap("x", 1));
        Recorder r = new Recorder();
        hub.attach(r);
        assertEquals(List.of("initSuccess{}", "lock{x=1}"), r.events);
        hub.emit("unlock");
        assertEquals("unlock{}", r.events.get(2));
    }

    @Test
    public void keepsAtMostTwentyPendingEventsPerName() {
        WS1EventHub hub = new WS1EventHub();
        for (int i = 0; i < 25; i++) hub.emit("stopNetworkActivity", Collections.<String, Object>singletonMap("status", i));
        hub.emit("lock");
        Recorder r = new Recorder();
        hub.attach(r);
        assertEquals(21, r.events.size());
        assertEquals("stopNetworkActivity{status=5}", r.events.get(0));
        assertEquals("lock{}", r.events.get(20));
    }

    @Test
    public void dropsAPendingEventWhenItsOppositeComes() {
        WS1EventHub hub = new WS1EventHub();
        hub.emit("initFailure");
        hub.emit("lock");
        hub.emit("stopNetworkActivity");
        hub.emit("unlock");
        hub.emit("initSuccess");
        Recorder r = new Recorder();
        hub.attach(r);
        assertEquals(List.of("stopNetworkActivity{}", "unlock{}", "initSuccess{}"), r.events);
    }

    @Test
    public void pendingEventsCanBeTakenByName() {
        WS1PendingEvents pending = new WS1PendingEvents();
        pending.add("lock", null);
        pending.add("wipe", null);
        pending.add("lock", null);
        assertEquals(2, pending.take("lock").size());
        assertEquals(1, pending.takeAll().size());
        assertTrue(pending.takeAll().isEmpty());
    }

    @Test
    public void detachOnlyRemovesTheActiveSinkAndBuffersAgain() {
        WS1EventHub hub = new WS1EventHub();
        Recorder first = new Recorder();
        Recorder second = new Recorder();
        hub.attach(first);
        hub.attach(second);
        hub.detach(first); // stale detach: no effect
        hub.emit("lock");
        assertEquals(List.of("lock{}"), second.events);
        assertTrue(first.events.isEmpty());
        hub.detach(second);
        hub.emit("wipe");
        Recorder third = new Recorder();
        hub.attach(third);
        assertEquals(List.of("wipe{}"), third.events);
    }

    @Test(expected = UnsupportedOperationException.class)
    public void payloadsAreImmutableCopies() {
        WS1EventHub hub = new WS1EventHub();
        final Map<String, Object>[] got = new Map[1];
        hub.attach((name, data) -> got[0] = data);
        hub.emit("lock", new java.util.HashMap<String, Object>());
        got[0].put("x", 1);
    }
}
