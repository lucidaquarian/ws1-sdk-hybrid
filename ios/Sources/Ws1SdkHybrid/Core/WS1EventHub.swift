import Foundation

/// Receives SDK events: the event name and its payload.
public typealias WS1EventSink = (_ eventName: String, _ data: [String: Any]) -> Void

/// Delivers SDK events to the active sink. Events emitted while no sink is attached (for
/// example, initSuccess before JavaScript subscribed) are kept, at most
/// `maxPendingPerEvent` per event name, and flushed in order when a sink attaches.
///
/// Used on the main thread only.
public final class WS1EventHub {
    public static let maxPendingPerEvent = 20

    private var pending: [(name: String, data: [String: Any])] = []
    private var sink: WS1EventSink?
    private var sinkToken: UUID?

    /// Attaches a sink, replacing any previous one, and flushes buffered events to it.
    /// Returns a token for `detach`.
    @discardableResult
    public func attach(_ newSink: @escaping WS1EventSink) -> UUID {
        let token = UUID()
        sink = newSink
        sinkToken = token
        let flush = pending
        pending.removeAll()
        for event in flush { newSink(event.name, event.data) }
        return token
    }

    /// Detaches the sink if it is still the one `token` was issued for.
    public func detach(_ token: UUID?) {
        guard let token = token, token == sinkToken else { return }
        sink = nil
        sinkToken = nil
    }

    public func emit(_ eventName: String, _ data: [String: Any] = [:]) {
        if let sink = sink {
            sink(eventName, data)
            return
        }
        let count = pending.filter { $0.name == eventName }.count
        if count >= WS1EventHub.maxPendingPerEvent,
           let oldest = pending.firstIndex(where: { $0.name == eventName }) {
            pending.remove(at: oldest)
        }
        pending.append((eventName, data))
    }
}
