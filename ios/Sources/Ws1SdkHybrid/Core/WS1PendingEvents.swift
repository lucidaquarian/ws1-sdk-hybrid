import Foundation

/// Events waiting for a listener, in order. Keeps at most `maxPerEvent` per event name
/// (dropping the oldest), and drops the waiting copies of an event when its opposite is added:
/// a listener added after a lock and an unlock must not receive the stale lock.
///
/// Used on the main thread only.
public struct WS1PendingEvents {
    public static let maxPerEvent = 20

    private static let opposites: [String: String] = [
        "lock": "unlock", "unlock": "lock",
        "stopNetworkActivity": "resumeNetworkActivity", "resumeNetworkActivity": "stopNetworkActivity",
        "initSuccess": "initFailure", "initFailure": "initSuccess",
    ]

    private var events: [(name: String, data: [String: Any])] = []

    public init() {}

    /// Drops the waiting copies of the opposite of this event, which it makes stale.
    public mutating func supersede(_ name: String) {
        guard let opposite = WS1PendingEvents.opposites[name] else { return }
        events.removeAll { $0.name == opposite }
    }

    public mutating func add(_ name: String, _ data: [String: Any]) {
        supersede(name)
        if events.filter({ $0.name == name }).count >= WS1PendingEvents.maxPerEvent,
           let oldest = events.firstIndex(where: { $0.name == name }) {
            events.remove(at: oldest)
        }
        events.append((name, data))
    }

    /// Removes and returns every waiting event, in order.
    public mutating func takeAll() -> [(name: String, data: [String: Any])] {
        let out = events
        events.removeAll()
        return out
    }

    /// Removes and returns the waiting events with this name, in order.
    public mutating func take(_ name: String) -> [[String: Any]] {
        let out = events.filter { $0.name == name }.map { $0.data }
        events.removeAll { $0.name == name }
        return out
    }
}
