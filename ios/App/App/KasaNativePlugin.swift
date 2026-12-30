// KASA.Rx's own plugin for the web app (src/lib/apple.ts):
// - setSnapshot: today's plan for the widgets and the Apple Watch
// - takePending: habits ticked on a widget or the watch since the app last looked
// - health*: reads (never writes) Apple Health figures for habits and goals linked to it
import Capacitor
import Foundation
import HealthKit

@objc(KasaNativePlugin)
public class KasaNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KasaNativePlugin"
    public let jsName = "KasaNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takePending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthAuthorize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthDaily", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "healthLatest", returnType: CAPPluginReturnPromise),
    ]
    private lazy var store = HKHealthStore()

    override public func load() {
        WatchLink.shared.onTap = { [weak self] in self?.notifyListeners("pending", data: [:]) }
    }

    // MARK: widgets and watch

    @objc func setSnapshot(_ call: CAPPluginCall) {
        let data = call.getString("json").flatMap { $0.isEmpty ? nil : $0.data(using: .utf8) }
        KasaShared.saveSnapshot(data)
        WatchLink.shared.send(KasaShared.snapshotData())
        call.resolve()
    }

    @objc func takePending(_ call: CAPPluginCall) {
        let list = KasaShared.takePending().map { ["type": $0.type, "id": $0.id, "date": $0.date, "at": $0.at] as [String: Any] }
        call.resolve(["actions": list])
    }

    // MARK: Apple Health (read only)

    private func type(_ name: String) -> HKObjectType? {
        switch name {
        case "steps": return HKQuantityType.quantityType(forIdentifier: .stepCount)
        case "exercise": return HKQuantityType.quantityType(forIdentifier: .appleExerciseTime)
        case "water": return HKQuantityType.quantityType(forIdentifier: .dietaryWater)
        case "weight": return HKQuantityType.quantityType(forIdentifier: .bodyMass)
        case "sleep": return HKCategoryType.categoryType(forIdentifier: .sleepAnalysis)
        case "mindful": return HKCategoryType.categoryType(forIdentifier: .mindfulSession)
        case "workout": return HKObjectType.workoutType()
        default: return nil
        }
    }

    @objc func healthAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func healthAuthorize(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.resolve(["ok": false]) }
        let types = Set((call.getArray("types", String.self) ?? []).compactMap { type($0) })
        guard !types.isEmpty else { return call.resolve(["ok": false]) }
        // Apple never says whether reading was allowed: if it wasn't, the readings simply come back empty
        store.requestAuthorization(toShare: nil, read: types) { ok, _ in call.resolve(["ok": ok]) }
    }

    private static let dayFormat: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    /// Daily totals from `from` to `to` (YYYY-MM-DD, inclusive): steps, exercise minutes, litres of water,
    /// hours asleep (counted on the morning you woke), mindful minutes, or the number of workouts.
    @objc func healthDaily(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), let name = call.getString("type"), let t = type(name),
              let fromS = call.getString("from"), let toS = call.getString("to"),
              let from = Self.dayFormat.date(from: fromS), let toDay = Self.dayFormat.date(from: toS) else { return call.reject("Bad request") }
        let cal = Calendar.current
        let start = cal.startOfDay(for: from)
        guard let end = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: toDay)), end > start,
              cal.dateComponents([.day], from: start, to: end).day ?? 0 <= 62 else { return call.reject("Bad range") }
        let done: ([String: Double]) -> Void = { totals in
            call.resolve(["days": totals.keys.sorted().map { ["date": $0, "value": totals[$0]!] }])
        }

        if let q = t as? HKQuantityType {
            let unit: HKUnit = name == "steps" ? .count() : name == "exercise" ? .minute() : name == "water" ? .liter() : .gramUnit(with: .kilo)
            let query = HKStatisticsCollectionQuery(quantityType: q, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: start, end: end),
                                                    options: .cumulativeSum, anchorDate: start, intervalComponents: DateComponents(day: 1))
            query.initialResultsHandler = { _, results, _ in
                var totals: [String: Double] = [:]
                results?.enumerateStatistics(from: start, to: end) { s, _ in
                    if let v = s.sumQuantity()?.doubleValue(for: unit), v > 0 { totals[Self.dayFormat.string(from: s.startDate)] = v }
                }
                done(totals)
            }
            store.execute(query)
        } else if name == "workout" {
            let query = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: HKQuery.predicateForSamples(withStart: start, end: end),
                                      limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
                var totals: [String: Double] = [:]
                for s in samples ?? [] { totals[Self.dayFormat.string(from: s.startDate), default: 0] += 1 }
                done(totals)
            }
            store.execute(query)
        } else if let c = t as? HKCategoryType {
            // Sleep counts towards the day you woke up, so look from the evening before
            let qStart = name == "sleep" ? start.addingTimeInterval(-12 * 3600) : start
            let query = HKSampleQuery(sampleType: c, predicate: HKQuery.predicateForSamples(withStart: qStart, end: end),
                                      limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
                let list = (samples as? [HKCategorySample] ?? []).filter { name != "sleep" || Self.asleep($0.value) }
                // A phone and a watch can both record the same sleep or session: merge overlapping times, per day
                var byDay: [String: [(Date, Date)]] = [:]
                for s in list {
                    let key = Self.dayFormat.string(from: name == "sleep" ? s.endDate : s.startDate)
                    byDay[key, default: []].append((s.startDate, s.endDate))
                }
                var totals: [String: Double] = [:]
                for (key, spans) in byDay {
                    guard key >= fromS && key <= toS else { continue }
                    var secs = 0.0, cur: (Date, Date)? = nil
                    for span in spans.sorted(by: { $0.0 < $1.0 }) {
                        if let c0 = cur, span.0 <= c0.1 { cur = (c0.0, max(c0.1, span.1)) }
                        else { if let c0 = cur { secs += c0.1.timeIntervalSince(c0.0) }; cur = span }
                    }
                    if let c0 = cur { secs += c0.1.timeIntervalSince(c0.0) }
                    let v = name == "sleep" ? secs / 3600 : secs / 60
                    if v > 0 { totals[key] = (v * 10).rounded() / 10 }
                }
                done(totals)
            }
            store.execute(query)
        } else {
            call.reject("Unknown type")
        }
    }

    private static func asleep(_ v: Int) -> Bool {
        if #available(iOS 16.0, *) {
            return [HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue, HKCategoryValueSleepAnalysis.asleepCore.rawValue,
                    HKCategoryValueSleepAnalysis.asleepDeep.rawValue, HKCategoryValueSleepAnalysis.asleepREM.rawValue].contains(v)
        }
        return v == HKCategoryValueSleepAnalysis.asleep.rawValue
    }

    /// The latest reading (weight, in kg), with its day.
    @objc func healthLatest(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), call.getString("type") == "weight",
              let q = HKQuantityType.quantityType(forIdentifier: .bodyMass) else { return call.reject("Bad request") }
        let query = HKSampleQuery(sampleType: q, predicate: nil, limit: 1,
                                  sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)]) { _, samples, _ in
            guard let s = samples?.first as? HKQuantitySample else { return call.resolve([:]) }
            call.resolve(["value": (s.quantity.doubleValue(for: .gramUnit(with: .kilo)) * 10).rounded() / 10, "date": Self.dayFormat.string(from: s.endDate)])
        }
        store.execute(query)
    }
}
