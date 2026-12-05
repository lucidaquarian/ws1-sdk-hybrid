package io.github.lucidaquarian.ws1sdk.core;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;

public class WS1ListsTest {
    @Test
    public void parsesJsonArrays() {
        assertEquals(Arrays.asList("com.a", "com.b"),
                WS1Lists.parseAllowedApplications(" [\"com.a\", \"com.b\"] "));
    }

    @Test
    public void parsesSeparatedLists() {
        assertEquals(Arrays.asList("com.a", "com.b", "com.c"),
                WS1Lists.parseAllowedApplications("com.a, com.b;com.c\ncom.a"));
    }

    @Test
    public void emptyInputGivesEmptyList() {
        assertEquals(Collections.emptyList(), WS1Lists.parseAllowedApplications(null));
        assertEquals(Collections.emptyList(), WS1Lists.parseAllowedApplications("  "));
        assertEquals(Collections.emptyList(), WS1Lists.parseAllowedApplications("[]"));
    }
}
