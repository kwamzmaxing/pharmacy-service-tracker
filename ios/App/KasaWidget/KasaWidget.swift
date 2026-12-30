// KASA.Rx widgets: today's habits (tick them off from the Home Screen), the next planned time, tasks due
// and a goal. Lock Screen widgets show how many habits are done. They show what the app last saved:
// ticks made here reach the app, and your account, the next time it opens.
import AppIntents
import SwiftUI
import WidgetKit

private let brand = Color(red: 0.36, green: 0.43, blue: 0.94)
private let surface = Color(red: 0.09, green: 0.09, blue: 0.13)

struct KasaEntry: TimelineEntry {
    let date: Date
    let snap: KasaShared.Snapshot?
    var dayKey: String { KasaShared.day(date) }
    var day: KasaShared.Day? { snap?.day(dayKey) }
    var next: KasaShared.Block? { snap?.next(after: date) }
}

struct KasaProvider: TimelineProvider {
    func placeholder(in context: Context) -> KasaEntry { KasaEntry(date: Date(), snap: nil) }
    func getSnapshot(in context: Context, completion: @escaping (KasaEntry) -> Void) { completion(KasaEntry(date: Date(), snap: KasaShared.snapshot())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<KasaEntry>) -> Void) {
        let snap = KasaShared.snapshot(), now = Date(), cal = Calendar.current
        var times: [Date] = [now]
        // Refresh as each planned time ends (so "Next" moves on), and at midnight
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = .current; f.dateFormat = "yyyy-MM-dd HH:mm"
        for b in snap?.blocks ?? [] { if let d = f.date(from: "\(b.date) \(b.end)"), d > now { times.append(d) } }
        let midnight = cal.startOfDay(for: now.addingTimeInterval(86_400))
        times.append(midnight)
        let entries = Array(Set(times)).sorted().prefix(20).map { KasaEntry(date: $0, snap: snap) }
        completion(Timeline(entries: entries, policy: .after(midnight.addingTimeInterval(3600))))
    }
}

struct TickHabitIntent: AppIntent {
    static var title: LocalizedStringResource = "Tick off a habit"
    static var isDiscoverable: Bool = false
    @Parameter(title: "Habit") var habitId: String
    @Parameter(title: "Day") var day: String
    init() {}
    init(habitId: String, day: String) { self.habitId = habitId; self.day = day }
    func perform() async throws -> some IntentResult {
        KasaShared.tap(habit: habitId, date: day)
        return .result()
    }
}

struct HabitRow: View {
    let h: KasaShared.Habit
    let day: String
    var body: some View {
        HStack(spacing: 8) {
            if h.tappable {
                Button(intent: TickHabitIntent(habitId: h.id, day: day)) {
                    Image(systemName: h.done ? "checkmark.circle.fill" : "circle")
                        .font(.system(size: 18, weight: .medium))
                        .foregroundStyle(h.done ? brand : .secondary)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(h.done ? "\(h.title), done. Tap to undo" : "Tick off \(h.title)")
            } else {
                Image(systemName: h.kind == "avoid" ? "nosign" : "number")
                    .font(.system(size: 14)).foregroundStyle(.secondary).frame(width: 18)
            }
            Text(h.title).font(.system(size: 13, weight: .medium)).lineLimit(1)
                .strikethrough(h.done && h.tappable, color: .secondary)
                .foregroundStyle(h.done && h.tappable ? .secondary : .primary)
            Spacer(minLength: 4)
            if let t = h.times, t > 1 { Text("\(h.count ?? 0)/\(t)").font(.system(size: 12)).monospacedDigit().foregroundStyle(.secondary) }
            if h.kind == "number" { Text(KasaShared.valueText(h)).font(.system(size: 12)).monospacedDigit().foregroundStyle(.secondary) }
        }
    }
}

struct NextView: View {
    let b: KasaShared.Block?
    let today: String
    var body: some View {
        if let b {
            VStack(alignment: .leading, spacing: 1) {
                Text(b.date == today ? "NEXT" : "TOMORROW").font(.system(size: 10, weight: .semibold)).foregroundStyle(brand)
                Text(b.title).font(.system(size: 13, weight: .medium)).lineLimit(1)
                Text("\(b.start)–\(b.end)").font(.system(size: 12)).monospacedDigit().foregroundStyle(.secondary)
            }
        }
    }
}

struct EmptyStateView: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("KASA.Rx").font(.system(size: 13, weight: .semibold)).foregroundStyle(brand)
            Text("Open the app and sign in to see today’s plan here.").font(.system(size: 12)).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct KasaWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: KasaEntry

    var body: some View {
        Group {
            if entry.snap == nil { EmptyStateView() } else {
                switch family {
                case .accessoryCircular: circular
                case .accessoryRectangular: rectangular
                case .accessoryInline: inline
                case .systemSmall: small
                default: list
                }
            }
        }
        .containerBackground(for: .widget) { surface }
    }

    private var p: (done: Int, total: Int) { KasaShared.progress(entry.day) }

    private var circular: some View {
        Gauge(value: Double(p.done), in: 0...Double(max(p.total, 1))) { Text("Habits") } currentValueLabel: { Text("\(p.done)") }
            .gaugeStyle(.accessoryCircularCapacity)
            .accessibilityLabel("\(p.done) of \(p.total) habits done today")
    }
    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("Habits \(p.done) of \(p.total)").font(.headline)
            if let b = entry.next { Text("\(b.start) \(b.title)").lineLimit(1) }
            else if let d = entry.day, d.tasksDue > 0 { Text("\(d.tasksDue) task\(d.tasksDue == 1 ? "" : "s") today") }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    private var inline: some View { Text("\(p.done) of \(p.total) habits done") }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("TODAY").font(.system(size: 10, weight: .semibold)).foregroundStyle(brand)
            if p.total > 0 {
                Text("\(p.done) of \(p.total)").font(.system(size: 26, weight: .semibold)).monospacedDigit()
                Text("habits done").font(.system(size: 12)).foregroundStyle(.secondary)
                ProgressView(value: Double(p.done), total: Double(p.total)).tint(brand)
            } else {
                Text("No habits today").font(.system(size: 13)).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            NextView(b: entry.next, today: entry.dayKey)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private var list: some View {
        let large = family == .systemLarge
        let habits = Array((entry.day?.habits ?? []).prefix(large ? 7 : 3))
        return VStack(alignment: .leading, spacing: large ? 8 : 6) {
            HStack {
                Text("TODAY").font(.system(size: 10, weight: .semibold)).foregroundStyle(brand)
                Spacer()
                if p.total > 0 { Text("\(p.done) of \(p.total) habits").font(.system(size: 11)).monospacedDigit().foregroundStyle(.secondary) }
            }
            if habits.isEmpty { Text("No habits today").font(.system(size: 13)).foregroundStyle(.secondary) }
            ForEach(habits) { HabitRow(h: $0, day: entry.dayKey) }
            Spacer(minLength: 0)
            HStack(alignment: .bottom) {
                NextView(b: entry.next, today: entry.dayKey)
                Spacer()
                if let d = entry.day, d.tasksDue > 0 {
                    VStack(alignment: .trailing, spacing: 1) {
                        Text("TASKS").font(.system(size: 10, weight: .semibold)).foregroundStyle(brand)
                        Text("\(d.tasksDue) due").font(.system(size: 13, weight: .medium))
                    }
                }
            }
            if large, let g = entry.snap?.goal {
                VStack(alignment: .leading, spacing: 3) {
                    HStack { Text(g.title).font(.system(size: 12)).lineLimit(1); Spacer(); Text("\(g.pct)%").font(.system(size: 12)).monospacedDigit() }
                    ProgressView(value: Double(g.pct), total: 100).tint(brand)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct KasaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "KasaToday", provider: KasaProvider()) { KasaWidgetView(entry: $0) }
            .configurationDisplayName("Today")
            .description("Your habits for today, with the next planned time and tasks due. Tick habits off from here.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct KasaWidgets: WidgetBundle {
    var body: some Widget { KasaWidget() }
}
