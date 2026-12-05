package io.github.lucidaquarian.ws1sdk.core;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Parsing of list-valued SDK settings. */
public final class WS1Lists {
    private WS1Lists() {}

    /**
     * Parses the "AllowedApplications" DLP setting. The console stores package names either
     * as a JSON array of strings or as a list separated by commas, semicolons or newlines;
     * both are accepted. Returns an empty list for null or blank input.
     */
    public static List<String> parseAllowedApplications(String raw) {
        if (raw == null) return Collections.emptyList();
        String s = raw.trim();
        if (s.startsWith("[") && s.endsWith("]")) s = s.substring(1, s.length() - 1);
        List<String> out = new ArrayList<>();
        for (String part : s.split("[,;\\r\\n]")) {
            String item = part.trim();
            if (item.length() >= 2 && item.startsWith("\"") && item.endsWith("\"")) {
                item = item.substring(1, item.length() - 1).trim();
            }
            if (!item.isEmpty() && !out.contains(item)) out.add(item);
        }
        return out;
    }
}
