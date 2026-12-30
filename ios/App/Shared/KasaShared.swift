// What the iPhone app, its widgets and the Apple Watch app share: today's plan as the app last saw it
// (a "snapshot"), and taps made on a widget or the watch, queued until the app next opens and applies them.
// The app writes the snapshot whenever the plan changes (KasaNativePlugin.setSnapshot).
import Foundation
#if canImport(WidgetKit)
import WidgetKit
#endif

enum KasaShared {
    static let group = "group.uk.co.kasarx.web"
    static let snapshotKey = "kasa.snapshot"
    static let pendingKey = "kasa.pending"

    struct Habit: Codable, Identifiable, Hashable {
        var id: String
        var title: String
        /// "check" (done or not, or `times` a day), "number" (a figure each day) or "avoid" (cutting it out)
        var kind: String
        var done: Bool
        var count: Int?
        var times: Int?
        var value: Double?
        var unit: String?
        var aim: Double?
        var tappable: Bool { kind == "check" }
    }
    struct Task: Codable, Hashable { var title: String; var time: String? }
    struct Day: Codable, Hashable { var date: String; var habits: [Habit]; var tasksDue: Int; var tasks: [Task] }
    struct Block: Codable, Hashable { var title: String; var date: String; var start: String; var end: String }
    struct Goal: Codable, Hashable { var title: String; var pct: Int }
    struct Snapshot: Codable {
        var updated: String
        /// Today and tomorrow, so widgets are right after midnight before the app has opened
        var days: [Day]
        /// Planned time today and tomorrow, in order
        var blocks: [Block]
        var goal: Goal?
        func day(_ date: String) -> Day? { days.first { $0.date == date } }
        /// The next planned time that hasn't finished yet
        func next(after now: Date = Date()) -> Block? {
            let d = KasaShared.day(now), t = KasaShared.time(now)
            return blocks.first { $0.date > d || ($0.date == d && $0.end > t) }
        }
    }
    struct Action: Codable { var type: String; var id: String; var date: String; var at: Double }

    static var defaults: UserDefaults? {
        #if os(watchOS)
        return UserDefaults.standard
        #else
        return UserDefaults(suiteName: group)
        #endif
    }

    static func snapshot() -> Snapshot? {
        guard let data = defaults?.data(forKey: snapshotKey) else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }
    static func snapshotData() -> Data? { defaults?.data(forKey: snapshotKey) }

    /// From the app. An empty value (signed out) clears it.
    static func saveSnapshot(_ data: Data?) {
        if let data, (try? JSONDecoder().decode(Snapshot.self, from: data)) != nil { defaults?.set(data, forKey: snapshotKey) }
        else { defaults?.removeObject(forKey: snapshotKey); defaults?.removeObject(forKey: pendingKey) }
        reload()
    }

    static func pending() -> [Action] {
        guard let data = defaults?.data(forKey: pendingKey) else { return [] }
        return (try? JSONDecoder().decode([Action].self, from: data)) ?? []
    }
    static func takePending() -> [Action] {
        let list = pending()
        defaults?.removeObject(forKey: pendingKey)
        return list
    }

    /// Flip a habit in a snapshot, the same way a tap in the app does: done or not, or one more time up to its count.
    static func flip(_ h: inout Habit) {
        if let t = h.times, t > 1 {
            let c = (h.count ?? 0) >= t ? 0 : (h.count ?? 0) + 1
            h.count = c
            h.done = c >= t
        } else {
            h.done.toggle()
        }
    }
    static func flip(_ s: inout Snapshot, habit id: String, date: String) {
        guard let di = s.days.firstIndex(where: { $0.date == date }), let hi = s.days[di].habits.firstIndex(where: { $0.id == id }) else { return }
        flip(&s.days[di].habits[hi])
    }

    #if !os(watchOS)
    /// A tap on a widget, or one passed on from the watch: shown straight away, and queued for the app.
    static func tap(habit id: String, date: String) {
        var list = pending()
        list.append(Action(type: "habit", id: id, date: date, at: Date().timeIntervalSince1970))
        if let data = try? JSONEncoder().encode(Array(list.suffix(200))) { defaults?.set(data, forKey: pendingKey) }
        if var s = snapshot() {
            flip(&s, habit: id, date: date)
            if let data = try? JSONEncoder().encode(s) { defaults?.set(data, forKey: snapshotKey) }
        }
        reload()
    }
    #endif

    static func reload() {
        #if canImport(WidgetKit)
        if #available(iOS 14.0, watchOS 9.0, *) { WidgetCenter.shared.reloadAllTimelines() }
        #endif
    }

    private static func formatter(_ f: String) -> DateFormatter {
        let d = DateFormatter()
        d.calendar = Calendar(identifier: .gregorian)
        d.locale = Locale(identifier: "en_US_POSIX")
        d.timeZone = .current
        d.dateFormat = f
        return d
    }
    static func day(_ date: Date = Date()) -> String { formatter("yyyy-MM-dd").string(from: date) }
    static func time(_ date: Date = Date()) -> String { formatter("HH:mm").string(from: date) }

    /// "3 of 5" for the habits that can be done today (not ones being cut out)
    static func progress(_ day: Day?) -> (done: Int, total: Int) {
        let list = (day?.habits ?? []).filter { $0.kind != "avoid" }
        return (list.filter(\.done).count, list.count)
    }
    static func valueText(_ h: Habit) -> String {
        guard let v = h.value else { return "–" }
        let n = v.rounded() == v ? String(Int(v)) : String(format: "%.1f", v)
        return [n, h.unit].compactMap { $0 }.joined(separator: " ")
    }
}
