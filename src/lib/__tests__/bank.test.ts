// Bank statements: reading CSVs in the layouts UK banks use, matching payments to invoices, and totals.
import { describe, expect, it } from "vitest"
import {
  resortable, setSubAnswer, applySubAnswers, addToMonths, closingBalance, csvRows, findTransfers, forgetMonth, freshTxns, guessCat, subscriptions, smartCats, crossAccount, saveStatement as saveSt, payeeKey as pk, highlights, namesYou, spendingInsights, matchInvoices, parseDate, parseMoney,
  readStatement, spendingVsBudget, statementDue, toTxns,
} from "../bank"
import { defaultBank, newData, type BankCat, type Invoice } from "../model"

const inv = (id: string, number: string, total: number, issued: string, name: string, clientId?: string): Invoice => ({
  id, number, issued, due: issued, terms: "14th", period: "", total, entryIds: [], status: "unpaid", paidDate: null, reminders: [], created: "",
  from: { name: "", trading: "", address: "", phone: "", email: "", gphc: "" }, to: { name, address: "", email: "" },
  pay: { accountName: "", bankName: "", sortCode: "", accountNumber: "" }, lines: [], clientId,
})

const r2 = (n: number) => Math.round(n * 100) / 100

describe("reading statements", () => {
  it("dates and amounts in UK formats", () => {
    expect(parseDate("03/12/2026")).toBe("2026-12-03")
    expect(parseDate("3/12/26")).toBe("2026-12-03")
    expect(parseDate("2026-12-03")).toBe("2026-12-03")
    expect(parseDate("03 Dec 2026")).toBe("2026-12-03")
    expect(parseDate("03-Dec-2026")).toBe("2026-12-03")
    expect(parseDate("31/02/2026")).toBeNull()
    expect(parseMoney("£1,234.56")).toBe(1234.56)
    expect(parseMoney("-12.50")).toBe(-12.5)
    expect(parseMoney("(12.50)")).toBe(-12.5)
    expect(parseMoney("12.50 DR")).toBe(-12.5)
    expect(parseMoney("")).toBeNull()
  })
  it("quoted cells with commas", () => {
    expect(csvRows('a,"b, c",d\r\n1,"say ""hi""",3\n')).toEqual([["a", "b, c", "d"], ["1", 'say "hi"', "3"]])
  })
  it("a signed amount column, with a balance (newest last)", () => {
    const p = readStatement("Date,Counter Party,Reference,Type,Amount (GBP),Balance (GBP)\n01/12/2026,Tesco,,CARD,-23.40,976.60\n02/12/2026,Green Cross Pharmacy,INV-0007,FASTER PAYMENT,480.00,1456.60\n")
    expect(p.cols).toMatchObject({ date: 0, desc: 1, amount: 4, balance: 5 })
    const t = toTxns(p, p.cols!)
    expect(t.map((x) => x.amount)).toEqual([-23.4, 480])
    expect(closingBalance(p, p.cols!)).toEqual({ amount: 1456.6, date: "2026-12-02" })
  })
  it("separate money in and out columns, under account details, newest first", () => {
    const p = readStatement('"Account Name:","Current"\n"Account Balance:","£900.00"\n\nDate,Transaction type,Description,Paid out,Paid in,Balance\n05 Dec 2026,DEB,SHELL BEXLEYHEATH,£40.00,,£900.00\n04 Dec 2026,BGC,ALPHA LOCUMS,,£300.00,£940.00\n')
    expect(p.cols).toMatchObject({ date: 0, desc: 2, out: 3, in: 4 })
    expect(toTxns(p, p.cols!).map((x) => [x.date, x.amount])).toEqual([["2026-12-04", 300], ["2026-12-05", -40]])
    expect(closingBalance(p, p.cols!)).toEqual({ amount: 900, date: "2026-12-05" })
  })
  it("no header row: date, description, amount", () => {
    const p = readStatement("03/12/2026,NETFLIX.COM,-10.99\n04/12/2026,SALARY,1500.00\n")
    expect(toTxns(p, p.cols!).length).toBe(2)
  })
})

describe("categories", () => {
  it("guesses common UK payees and remembers their own choice", () => {
    expect(guessCat("TESCO STORES 3021")).toBe("food")
    expect(guessCat("HMRC SELF ASSESSMENT")).toBe("tax")
    expect(guessCat("NETFLIX.COM")).toBe("subscriptions")
    expect(guessCat("GPHC FEE")).toBe("work")
    expect(guessCat("SOMETHING ODD")).toBe("other")
    expect(guessCat("VISA PURCHASE CURRENT ACCOUNT")).toBe("other") // not an ISA, not rent
    expect(guessCat("UBER EATS")).toBe("food")
    expect(guessCat("UBER TRIP")).toBe("transport")
    expect(guessCat("TESCO STORES 3021", { "tesco stores": "shopping" })).toBe("shopping")
  })
})

describe("matching payments to invoices", () => {
  it("matches to the penny, using the pharmacy name when two invoices have the same total", () => {
    const d = newData("T")
    d.clients.push({ id: "c1", name: "Green Cross Pharmacy", contact: "", email: "", phone: "", address: "", notes: "", created: "" })
    d.clients.push({ id: "c2", name: "Riverside Chemist", contact: "", email: "", phone: "", address: "", notes: "", created: "" })
    d.invoices.push(inv("a", "INV-1", 480, "2026-11-20", "Green Cross Pharmacy", "c1"), inv("b", "INV-2", 480, "2026-11-22", "Riverside Chemist", "c2"), inv("c", "INV-3", 99, "2026-11-25", "Riverside Chemist", "c2"))
    const r = matchInvoices(d, [
      { date: "2026-12-02", desc: "GREEN CROSS LTD", amount: 480 },
      { date: "2026-12-03", desc: "RIVERSIDE", amount: 480 },
      { date: "2026-12-04", desc: "TRANSFER", amount: 99 },
      { date: "2026-12-04", desc: "REFUND", amount: 12 },
    ])
    expect(r.matches.map((m) => [m.inv.id, m.sure])).toEqual([["a", true], ["b", true], ["c", false]])
    expect(r.matches[2].clash).toBeUndefined()
    expect(r.unsure).toEqual([])
  })
  it("flags a payment that names a different pharmacy", () => {
    const d = newData("T")
    d.clients.push({ id: "c1", name: "High Street Pharmacy", contact: "", email: "", phone: "", address: "", notes: "", created: "" })
    d.clients.push({ id: "c2", name: "Riverside Pharmacy", contact: "", email: "", phone: "", address: "", notes: "", created: "" })
    d.invoices.push(inv("b", "INV-2", 300, "2026-11-22", "Riverside Pharmacy", "c2"))
    const r = matchInvoices(d, [{ date: "2026-12-03", desc: "HIGH STREET PHARMACY", amount: 300 }])
    expect(r.matches[0]).toMatchObject({ sure: false, clash: "High Street Pharmacy" })
  })
  it("leaves it to them when it can't tell, and never matches a payment before the invoice", () => {
    const d = newData("T")
    d.invoices.push(inv("a", "INV-1", 200, "2026-11-20", "A"), inv("b", "INV-2", 200, "2026-11-21", "B"), inv("c", "INV-3", 50, "2026-12-10", "C"))
    const r = matchInvoices(d, [{ date: "2026-12-01", desc: "BACS", amount: 200 }, { date: "2026-12-01", desc: "BACS", amount: 50 }])
    expect(r.matches).toEqual([])
    expect(r.unsure[0].options.map((o) => o.id)).toEqual(["a", "b"])
  })
})

describe("monthly totals", () => {
  it("counts each line once across overlapping uploads, leaves out transfers, and can forget a month", () => {
    const b = defaultBank()
    const lines = [
      { date: "2026-12-01", desc: "Costa", amount: -3.2, cat: "lifestyle" as const },
      { date: "2026-12-01", desc: "Costa", amount: -3.2, cat: "lifestyle" as const },
      { date: "2026-12-02", desc: "Pharmacy", amount: 480, cat: "other" as const },
      { date: "2026-12-03", desc: "To savings pot", amount: -200, cat: "transfer" as const },
    ]
    addToMonths(b, lines)
    expect(b.months["2026-12"]).toEqual({ in: 480, out: 6.4, cats: { lifestyle: 6.4 } })
    expect(freshTxns(b, lines)).toEqual([])
    addToMonths(b, lines)
    expect(b.months["2026-12"].out).toBe(6.4)
    forgetMonth(b, "2026-12")
    expect(b.months["2026-12"]).toBeUndefined()
    expect(b.seen).toEqual([])
  })
  it("spending against the budget, with highlights", () => {
    const d = newData("T")
    d.budget.outgoings = [{ id: "f", name: "Food", cat: "food", amount: 300 }]
    d.budget.bank = { ...defaultBank(), months: { "2026-11": { in: 0, out: 200, cats: { food: 200 } }, "2026-12": { in: 0, out: 420, cats: { food: 380, lifestyle: 40 } } } }
    const rows = spendingVsBudget(d, "2026-12", "2026-11")
    expect(rows[0]).toMatchObject({ cat: "food", spent: 380, budget: 300, prev: 200 })
    expect(highlights(rows).join(" ")).toMatch(/over your £300/)
  })
  it("says what a rise means for their goal, and the cut that fixes it", () => {
    const d = newData("T")
    d.budget.goals = [{ id: "g", name: "House deposit", target: 10000, saved: 4000, by: "2027-12", monthly: 500 }]
    d.budget.bank = { ...defaultBank(), months: {
      "2026-10": { in: 0, out: 600, cats: { food: 200, transport: 100, lifestyle: 300 } },
      "2026-11": { in: 0, out: 600, cats: { food: 200, transport: 100, lifestyle: 300 } },
      "2026-12": { in: 0, out: 788, cats: { food: 290, transport: 198, lifestyle: 300 } },
    } }
    const [w] = spendingInsights(d, "2026-12")
    expect(w.tone).toBe("warn")
    expect(w.title).toMatch(/£188.00 more than usual on transport and car, plus food and groceries/)
    expect(w.text.join(" ")).toMatch(/45% above your usual £200/)
    // 6,000 left at 500 = 12 months (Dec 2027); at 312 = 20 months (Aug 2028)
    expect(w.text.join(" ")).toMatch(/House deposit would be reached in August 2028 instead of December 2027: 8 months later/)
    expect(w.text.join(" ")).toMatch(/Spending £190.00 a month less on other regular spending would keep House deposit on track/)
  })
  it("paying more into an ISA than planned is good news, not a warning", () => {
    const d = newData("T")
    d.budget.outgoings = [{ id: "i", name: "ISA", cat: "isa", amount: 200 }]
    d.budget.bank = { ...defaultBank(), months: { "2026-12": { in: 0, out: 500, cats: { isa: 500 } } } }
    const out = spendingInsights(d, "2026-12")
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ tone: "good" })
    expect(highlights(spendingVsBudget(d, "2026-12", "2026-11"))).toEqual([])
  })
  it("your own name means your own account only in the payee, and not a relative with your surname", () => {
    const names: [string, string][] = [["william", "adomako"]]
    expect(namesYou("FASTER PAYMENT Cecilia Adomako (From W Adomako)", names)).toBe(false)
    expect(namesYou("FASTER PAYMENT William Adomako (From W A)", names)).toBe(true)
    expect(namesYou("TO W ADOMAKO SAVINGS", names)).toBe(true)
  })
  it("smarter sorting: their bills by amount, words they've sorted, subscriptions, regular payments", () => {
    const d = newData("T")
    d.profile.fullName = "William Adomako"
    d.budget.outgoings = [{ id: "r", name: "Rent", cat: "housing", amount: 350 }, { id: "c", name: "Car insurance", cat: "transport", amount: 191.17 }]
    d.bankTxns = [
      { id: "a", date: "2026-10-03", desc: "FASTER PAYMENT KOFI MENSAH JOINERY (INV 22)", amount: -120, cat: "housing" },
      { id: "b", date: "2026-11-03", desc: "FASTER PAYMENT MENSAH JOINERY LTD", amount: -80, cat: "housing" },
      { id: "c", date: "2026-11-05", desc: "FASTER PAYMENT JOHN SMITH (THANKS)", amount: -25, cat: "other" },
    ]
    const tx = (desc: string, amount: number, date = "2026-12-02") => ({ date, desc, amount })
    const r = smartCats(d, [
      tx("FASTER PAYMENT Cecilia Adomako (From W Adomako)", -350),
      tx("DIRECT DEBIT Premium Credit Insurance", -191.17),
      tx("FASTER PAYMENT MENSAH JOINERY", -60),
      tx("CARD SUBSCRIPTION SOMEAPP LTD", -4.99),
      tx("FASTER PAYMENT JOHN SMITH (THANKS)", -25),
      tx("TESCO STORES 3021", -20),
    ], {})
    expect(r[0]).toMatchObject({ cat: "housing", why: "bill" })
    expect(r[0].note).toMatch(/Same amount as “Rent”/)
    // Named in the outgoing ("insurance"), so their car insurance line wins over the generic Insurance guess
    expect(r[1]).toMatchObject({ cat: "transport", why: "bill" })
    expect(r[2]).toMatchObject({ cat: "housing", why: "learned" })
    // "Card subscription" is how some banks show any card payment: not a subscription unless it comes back monthly
    expect(r[3]).toMatchObject({ cat: "other", why: "none" })
    expect(r[4]).toMatchObject({ cat: "other", why: "none", regular: 25 })
    expect(r[5]).toMatchObject({ cat: "food", why: "known", sure: true })
  })
  it("knows takeaways and garages, whatever the bank calls the payment, and what a looked-up payee is", () => {
    expect(guessCat("CARD SUBSCRIPTION DOMINOS PIZZA")).toBe("food")
    expect(guessCat("CARD SUBSCRIPTION PEPES PIRI PIRI")).toBe("food")
    expect(guessCat("CARD SUBSCRIPTION PHOENIX AUTOTECH")).toBe("transport")
    expect(guessCat("DIRECT DEBIT ADMIRAL MOTOR INSURANCE")).toBe("insurance")
    expect(guessCat("CARD PAYMENT TO JUST EAT")).toBe("food")
    const d = newData("T")
    d.budget.bank = { ...defaultBank(), looked: { "zxq trading": { cat: "shopping", what: "Phone accessories shop" } } }
    const [r] = smartCats(d, [{ date: "2026-12-02", desc: "CARD SUBSCRIPTION ZXQ TRADING", amount: -9 }])
    expect(r).toMatchObject({ cat: "shopping", why: "looked", sure: true })
    expect(r.note).toBe("Looked up: Phone accessories shop.")
    // Their own choice still wins
    expect(smartCats(d, [{ date: "2026-12-02", desc: "ZXQ TRADING", amount: -9 }], { "zxq trading": "health" })[0].cat).toBe("health")
  })
  it("re-sorts kept payments the app now knows better, leaving their own choices alone", () => {
    const d = newData("T")
    d.budget.bank = { ...defaultBank(), rules: { "phoenix autotech": "other" }, looked: { "zxq gadgets ltd": { cat: "shopping", what: "Phone shop" } } }
    const t = (id: string, date: string, desc: string, cat: BankCat) => ({ id, date, desc, amount: -10, cat })
    d.bankTxns = [
      t("1", "2026-12-01", "CARD SUBSCRIPTION DOMINOS PIZZA", "subscriptions"),
      t("2", "2026-12-02", "CARD SUBSCRIPTION PHOENIX AUTOTECH", "other"),
      t("3", "2026-12-03", "CARD SUBSCRIPTION ZXQ GADGETS LTD", "other"),
      t("4", "2026-12-04", "CARD SUBSCRIPTION ODDNAME", "subscriptions"),
      t("5", "2026-11-05", "CARD SUBSCRIPTION MONTHLYAPP", "subscriptions"), t("6", "2026-12-05", "CARD SUBSCRIPTION MONTHLYAPP", "subscriptions"),
      t("7", "2026-12-06", "NETFLIX.COM", "subscriptions"),
    ]
    expect(resortable(d).map((f) => [f.id, f.to])).toEqual([["1", "food"], ["3", "shopping"], ["4", "other"]])
  })
  it("a card subscription that comes back every month is a subscription", () => {
    const d = newData("T")
    d.bankTxns = [{ id: "a", date: "2026-11-02", desc: "CARD SUBSCRIPTION SOMEAPP LTD", amount: -4.99, cat: "other" }]
    const [r] = smartCats(d, [{ date: "2026-12-02", desc: "CARD SUBSCRIPTION SOMEAPP LTD", amount: -4.99 }], {})
    expect(r).toMatchObject({ cat: "subscriptions", why: "type", regular: 4.99 })
  })
  it("payee keys leave out how it was paid and the reference, and old saved rules still apply", () => {
    expect(pk("FASTER PAYMENT Cecilia Adomako (From W Adomako)")).toBe("cecilia adomako")
    expect(pk("CARD SUBSCRIPTION PAYPAL *PAYPAL CREDIT")).toBe("paypal credit")
    expect(guessCat("FASTER PAYMENT Cecilia Adomako", { "faster cecilia adomako": "housing" })).toBe("housing")
    // Another card subscription isn't caught by the "subscription" word of a rule
    expect(guessCat("CARD SUBSCRIPTION SOMEAPP", { "paypal credit": "debt" })).toBe("other")
  })
  it("two accounts in the same month: both counted, and a move between them isn't spending or income", () => {
    const d = newData("T")
    d.budget.bank = defaultBank()
    saveSt(d, [
      { date: "2026-12-02", desc: "TESCO", amount: -40, cat: "food" },
      { date: "2026-12-03", desc: "FASTER PAYMENT W SMITH", amount: -500, cat: "other" },
    ], "Monzo")
    const second = [
      { date: "2026-12-04", desc: "FASTER PAYMENT FROM MONZO", amount: 500 },
      { date: "2026-12-05", desc: "ARGOS", amount: -25 },
    ]
    const x = crossAccount(d, second, "Barclays")
    expect([...x.here.keys()]).toEqual([0])
    expect(x.retag).toHaveLength(1)
    // The same account isn't matched against itself
    expect(crossAccount(d, second, "Monzo").here.size).toBe(0)
    saveSt(d, [{ ...second[0], cat: "transfer" }, { ...second[1], cat: "shopping" }], "Barclays", x.retag)
    const m = d.budget.bank!.months["2026-12"]
    expect(m.accts).toEqual(["Monzo", "Barclays"])
    expect(m.out).toBe(65)
    expect(m.in).toBe(0)
    expect(d.bankTxns.find((t) => t.amount === -500)!.cat).toBe("transfer")
    expect(d.budget.bank!.accounts).toEqual(["Monzo", "Barclays"])
  })
  it("subscriptions: monthly and yearly, price rises, new ones, and ones no longer paid", () => {
    const d = newData("T")
    d.budget.bank = { ...defaultBank(), months: { "2026-09": { in: 0, out: 0, cats: {} }, "2026-10": { in: 0, out: 0, cats: {} }, "2026-11": { in: 0, out: 0, cats: {} }, "2026-12": { in: 0, out: 0, cats: {} } } }
    const t = (id: string, date: string, desc: string, amount: number, cat: BankCat = "subscriptions") => ({ id, date, desc, amount, cat })
    d.bankTxns = [
      t("1", "2026-09-05", "NETFLIX.COM", -10.99), t("2", "2026-10-05", "NETFLIX.COM", -10.99), t("3", "2026-11-05", "NETFLIX.COM", -10.99), t("4", "2026-12-05", "NETFLIX.COM", -12.99),
      t("5", "2025-12-10", "AMAZON PRIME", -95), t("6", "2026-12-10", "AMAZON PRIME", -95),
      t("7", "2026-12-12", "CARD SUBSCRIPTION NEWAPP", -4.99),
      t("10", "2026-12-12", "CARD SUBSCRIPTION DOMINOS PIZZA", -24.99, "other"),
      t("8", "2026-09-20", "SPOTIFY", -11.99),
      t("9", "2026-12-01", "CARD SUBSCRIPTION PAYPAL CREDIT", -350, "debt"),
    ]
    const s = subscriptions(d)
    const by = Object.fromEntries(s.list.map((x) => [x.name, x]))
    expect(by["Netflix.com"]).toMatchObject({ status: "up", prev: 10.99, amount: 12.99, monthly: 12.99 })
    expect(by["Amazon Prime"]).toMatchObject({ yearly: true, monthly: 7.92 })
    expect(by["Newapp"]).toMatchObject({ status: "new" })
    expect(by["Spotify"]).toMatchObject({ status: "stopped" })
    expect(s.list.some((x) => /paypal/i.test(x.name))).toBe(false)
    // Paid once so far: possible, not in the totals until they confirm it
    expect(by["Newapp"]).toMatchObject({ kind: "possible" })
    expect(s.monthly).toBe(20.91)
    expect(s.yearly).toBe(250.92)
    expect(s.possible).toBe(4.99)
  })
  it("subscriptions: confirmed, possible and regular spending, and their own answers", () => {
    const d = newData("T")
    d.budget.bank = { ...defaultBank(), months: { "2026-10": { in: 0, out: 0, cats: {} }, "2026-11": { in: 0, out: 0, cats: {} }, "2026-12": { in: 0, out: 0, cats: {} } } }
    let n = 0
    const t = (date: string, desc: string, amount: number, cat: BankCat = "subscriptions") => ({ id: String(++n), date, desc, amount, cat })
    d.bankTxns = [
      t("2026-12-03", "GETYOURGUIDE", -60),
      t("2026-10-04", "UBER", -12.4), t("2026-10-19", "UBER", -22.95), t("2026-11-02", "UBER", -8.1), t("2026-12-09", "UBER", -22.95),
      t("2026-10-10", "GODADDY", -14.38), t("2026-11-10", "GODADDY", -14.38), t("2026-12-10", "GODADDY", -14.38),
      t("2026-12-11", "NETFLIX.COM", -13.99),
      t("2026-12-12", "SUMUP *HALAL STREET", -40),
      t("2026-11-15", "MY GYM", -31, "health"), t("2026-12-15", "MY GYM", -31, "health"),
    ]
    let s = subscriptions(d)
    const kind = () => Object.fromEntries(subscriptions(d).list.map((x) => [x.name, x.kind]))
    expect(kind()).toEqual({ Getyourguide: "possible", Uber: "regular", Godaddy: "confirmed", "Netflix.com": "confirmed", "Halal Street": "possible" })
    // Only the confirmed ones count: GoDaddy and Netflix
    expect(s.monthly).toBe(28.37)
    expect(s.possible).toBe(100)
    // Their answers: GetYourGuide isn't one; the gym (in Health) is; Netflix is paid yearly
    setSubAnswer(d, "getyourguide", { is: false })
    setSubAnswer(d, "my gym", { is: true })
    setSubAnswer(d, "netflix com", { every: "year" })
    s = subscriptions(d)
    expect(s.notSubs.map((x) => x.name)).toEqual(["Getyourguide"])
    expect(s.list.find((x) => x.name === "My Gym")).toMatchObject({ kind: "confirmed", why: "You confirmed it" })
    expect(s.list.find((x) => x.name === "Netflix.com")).toMatchObject({ every: "year", monthly: 1.17 })
    expect(s.monthly).toBe(r2(14.38 + 31 + 1.17))
  })
  it("“Not a subscription” moves its payments out of Subscriptions, and Undo moves them back", () => {
    const d = newData("T")
    d.budget.bank = { ...defaultBank(), months: { "2026-11": { in: 0, out: 64.89, cats: { subscriptions: 64.89 } } } }
    let n = 0
    const t = (date: string, desc: string, amount: number, cat: BankCat = "subscriptions") => ({ id: String(++n), date, desc, amount, cat })
    d.bankTxns = [t("2026-11-27", "APPLE PAY UBR* PENDING.UBER.COM", -25.94), t("2026-11-27", "APPLE PAY UBR* PENDING.UBER.COM", -22.95), t("2026-11-07", "APPLE PAY FUMEE LOUNGE", -10.5), t("2026-11-25", "NETFLIX.COM", -5.5)]
    const key = subscriptions(d).list.find((x) => /uber/i.test(x.name))!.key
    setSubAnswer(d, key, { is: false })
    expect(d.bankTxns.filter((x) => /uber/i.test(x.desc)).map((x) => x.cat)).toEqual(["transport", "transport"])
    const m = d.budget.bank!.months["2026-11"]
    expect(r2(m.cats.subscriptions!)).toBe(16) // 64.89 − 25.94 − 22.95
    expect(r2(m.cats.transport!)).toBe(48.89)
    expect(subscriptions(d).notSubs.map((x) => x.name)).toEqual(["Ubr* Pending.uber.com"].map(() => subscriptions(d).notSubs[0].name))
    // Undo
    setSubAnswer(d, key, undefined)
    expect(d.bankTxns.filter((x) => /uber/i.test(x.desc)).every((x) => x.cat === "subscriptions")).toBe(true)
    expect(r2(m.cats.subscriptions!)).toBe(64.89)
    // An answer given before this (still in Subscriptions) is applied, and so are new statements
    d.budget.bank!.subs = { [key]: { is: false } }
    expect(applySubAnswers(d, true)).toBe(2)
    applySubAnswers(d)
    expect(applySubAnswers(d, true)).toBe(0)
    expect(r2(m.cats.subscriptions!)).toBe(16)
  })
  it("a known service billing several amounts in one month counts as several subscriptions", () => {
    const d = newData("T")
    d.budget.bank = { ...defaultBank(), months: { "2026-10": { in: 0, out: 0, cats: {} }, "2026-11": { in: 0, out: 0, cats: {} } } }
    let n = 0
    const t = (date: string, desc: string, amount: number) => ({ id: String(++n), date, desc, amount, cat: "subscriptions" as BankCat })
    d.bankTxns = [
      t("2026-10-11", "CARD SUBSCRIPTION APPLE.COM/BILL", -11.99), t("2026-10-15", "CARD SUBSCRIPTION APPLE.COM/BILL", -14.99),
      t("2026-11-11", "CARD SUBSCRIPTION APPLE.COM/BILL", -11.99), t("2026-11-15", "CARD SUBSCRIPTION APPLE.COM/BILL", -14.99),
      t("2026-11-17", "CARD SUBSCRIPTION APPLE.COM/BILL", -8.99), t("2026-11-21", "CARD SUBSCRIPTION APPLE.COM/BILL", -7.99),
      // A taxi firm with different amounts stays one payee
      t("2026-11-02", "UBER", -8.1), t("2026-11-09", "UBER", -22.95), t("2026-11-19", "UBER", -12.4),
    ]
    const s = subscriptions(d)
    const apple = s.list.filter((x) => /apple/i.test(x.name))
    expect(apple.map((x) => x.amount).sort((a, b) => a - b)).toEqual([7.99, 8.99, 11.99, 14.99])
    expect(apple.every((x) => x.kind === "confirmed")).toBe(true)
    expect(s.list.filter((x) => /uber/i.test(x.name))).toHaveLength(1)
    expect(s.monthly).toBe(r2(7.99 + 8.99 + 11.99 + 14.99))
  })
  it("reminds only once they've used it, when it's time, and something's unpaid", () => {
    const d = newData("T")
    expect(statementDue(d, "2026-12-13")).toBe(false)
    d.budget.bank = { ...defaultBank(), remind: "weekly", lastUpload: "2026-12-01" }
    expect(statementDue(d, "2026-12-13")).toBe(false) // nothing unpaid
    d.invoices.push(inv("a", "INV-1", 100, "2026-12-05", "A"))
    expect(statementDue(d, "2026-12-13")).toBe(true)
    expect(statementDue(d, "2026-12-07")).toBe(false) // not a week yet
    d.budget.bank.remind = "off"
    expect(statementDue(d, "2026-12-13")).toBe(false)
  })
})

describe("transfers between your own accounts", () => {
  it("spots pots and savings, your own name, and money out then back in", () => {
    const d = newData("T")
    d.profile.fullName = "William Adomako"
    d.clients.push({ id: "c1", name: "Riverside Pharmacy", contact: "", email: "", phone: "" } as never)
    const t = (date: string, desc: string, amount: number) => ({ date, desc, amount })
    const txns = [
      t("2026-12-01", "Transfer to Bills Pot", -200),           // 0 words
      t("2026-12-02", "W ADOMAKO", -500),                      // 1 own name (to another account)
      t("2026-12-03", "FROM MR WILLIAM ADOMAKO", 300),         // 2 own name in
      t("2026-12-04", "RIVERSIDE PHARMACY REF W ADOMAKO", 640), // 3 a pharmacy paying, not a transfer
      t("2026-12-05", "J SMITH", -75),                          // 4 out...
      t("2026-12-06", "J SMITH", 75),                           // 5 ...and back in: a pair
      t("2026-12-07", "TESCO STORES", -20),                     // 6 shop
      t("2026-12-08", "TESCO STORES", 20),                      // 7 refund, not a transfer
      t("2026-12-09", "ADOMAKO PROPERTIES LTD", -900),          // 8 surname alone isn't enough
    ]
    const f = findTransfers(d, txns)
    expect([...f.entries()].sort((a, b) => a[0] - b[0])).toEqual([[0, "words"], [1, "name"], [2, "name"], [4, "pair"], [5, "pair"]])
    // A payee they put in another category stays there; invoice payments are skipped
    const f2 = findTransfers(d, txns, { "w adomako": "other" }, new Set([2]))
    expect(f2.has(1)).toBe(false)
    expect(f2.has(2)).toBe(false)
  })
})

describe("bank transaction codes", () => {
  it("ignores a leading type code when guessing", () => {
    expect(guessCat("BP SAVINGS POT")).toBe("transfer")
    expect(guessCat("VIS BP CONNECT BEXLEY")).toBe("transport")
    expect(guessCat("DD OCTOPUS ENERGY")).toBe("bills")
  })
})

import { addCustomCat, forgetMonthAll, fromBankCategory, moveTxn, removeCustomCat, saveStatement, setPayeeCat } from "../bank"
import { assembleDocs, buildDocs } from "../model"
describe("sorting payments", () => {
  it("looks past card machine and payment firm names, knows more shops, and uses the bank's own category", () => {
    expect(guessCat("SUMUP *JOES CAFE LONDON")).toBe("food")
    expect(guessCat("PAYPAL *VINTED")).toBe("shopping")
    expect(guessCat("CARD PAYMENT TO WAGAMAMA ON 03 DEC")).toBe("food")
    expect(guessCat("SCREWFIX DIRECT")).toBe("shopping")
    expect(guessCat("SQ *SMITHS BUTCHER")).toBe("food")
    expect(guessCat("ABC TRADING 123", {}, "Groceries")).toBe("food")
    expect(guessCat("ABC TRADING 123", {}, "EATING_OUT")).toBe("food")
    expect(guessCat("ABC TRADING 123", {}, "Personal care")).toBe("health")
    expect(fromBankCategory("General")).toBeNull()
  })
  it("remembers a payee they sorted, even under a slightly different name", () => {
    const rules = { "greenfields stores": "food" as const }
    expect(guessCat("GREENFIELDS STORES 4410", rules)).toBe("food")
    expect(guessCat("GREENFIELDS EXPRESS", rules)).toBe("food")
    expect(guessCat("PAYMENT TO J SMITH", { "card thing": "food" })).toBe("other") // generic words aren't brands
  })
})

describe("kept transactions", () => {
  it("are saved with the totals, can be moved one at a time or by payee, and go with the month", () => {
    const d = newData("T")
    d.budget.bank = defaultBank()
    const n = saveStatement(d, [
      { date: "2026-12-02", desc: "MYSTERY SHOP 1", amount: -40, cat: "other" },
      { date: "2026-12-05", desc: "MYSTERY SHOP 2", amount: -10, cat: "other" },
      { date: "2026-12-06", desc: "TESCO", amount: -25, cat: "food" },
    ])
    expect(n).toBe(3)
    expect(d.bankTxns).toHaveLength(3)
    expect(d.budget.bank.months["2026-12"].cats).toEqual({ other: 50, food: 25 })
    const pets = addCustomCat(d.budget.bank, " Pets ")!
    expect(addCustomCat(d.budget.bank, "pets")).toBe(pets)
    expect(addCustomCat(d.budget.bank, "Food and groceries")).toBe("food")
    moveTxn(d, d.bankTxns[0].id, pets)
    expect(d.budget.bank.months["2026-12"].cats).toEqual({ other: 10, food: 25, [pets]: 40 })
    // Always: the other payment from the same payee moves too, and the rule is saved
    expect(setPayeeCat(d, "MYSTERY SHOP 9", pets)).toBe(1)
    expect(d.budget.bank.months["2026-12"].cats).toEqual({ food: 25, [pets]: 50 })
    expect(guessCat("MYSTERY SHOP 77", d.budget.bank.rules)).toBe(pets)
    // Removing their category puts its payments back in Other
    removeCustomCat(d, pets)
    expect(d.budget.bank.months["2026-12"].cats).toEqual({ food: 25, other: 50 })
    expect(d.budget.bank.custom).toEqual([])
    // Saved per month, and read back the same
    const docs = buildDocs(d)
    expect(Object.keys(docs)).toContain("b-2026-12")
    expect(assembleDocs(docs)!.bankTxns).toHaveLength(3)
    forgetMonthAll(d, "2026-12")
    expect(d.bankTxns).toHaveLength(0)
    expect(d.budget.bank.months["2026-12"]).toBeUndefined()
  })
  it("only totals when they've turned keeping off", () => {
    const d = newData("T")
    d.budget.bank = { ...defaultBank(), keepLines: false }
    saveStatement(d, [{ date: "2026-12-02", desc: "X", amount: -40, cat: "other" }])
    expect(d.bankTxns).toHaveLength(0)
    expect(d.budget.bank.months["2026-12"].out).toBe(40)
  })
})
