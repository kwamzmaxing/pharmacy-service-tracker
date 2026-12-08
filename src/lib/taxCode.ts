// Tax codes for locums who also have a PAYE job: what the code means, things worth checking, and whether the
// Self Assessment bill might be paid through the code. Wording follows GOV.UK (checked 8 Dec 2026):
//   gov.uk/tax-codes/what-your-tax-code-means, gov.uk/tax-codes/emergency-tax-codes, gov.uk/tax-codes/k-in-your-tax-code,
//   gov.uk/tax-codes/how-to-update-your-tax-code, gov.uk/pay-self-assessment-tax-bill/through-your-tax-code
// Nothing here changes the tax estimate itself: a code can rightly collect tax on things KASA.Rx can't see
// (company benefits, tax owed from an earlier year), so differences are shown for the person to check.

export const CODE_LINKS = {
  meaning: "https://www.gov.uk/tax-codes/what-your-tax-code-means",
  emergency: "https://www.gov.uk/tax-codes/emergency-tax-codes",
  k: "https://www.gov.uk/tax-codes/k-in-your-tax-code",
  update: "https://www.gov.uk/tax-codes/how-to-update-your-tax-code",
  codingOut: "https://www.gov.uk/pay-self-assessment-tax-bill/through-your-tax-code",
}

export type CodeKind = "L" | "M" | "N" | "T" | "0T" | "BR" | "D0" | "D1" | "D2" | "D3" | "NT" | "K"
export type ParsedCode = {
  /** The code tidied up, e.g. "1257L M1". */
  code: string
  region: "S" | "C" | null
  kind: CodeKind
  /** For number-and-letter codes: the tax-free amount the number stands for (GOV.UK: £11,000 is 1100L). */
  taxFree: number | null
  emergency: boolean
}

/** Reads a tax code like "1257L", "S1257L", "BR", "D0", "K475", "1257L W1" or "1257L X". Null if it isn't one. */
export function parseTaxCode(raw: string): ParsedCode | null {
  let s = (raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "")
  if (!s) return null
  let emergency = false
  const em = s.match(/(W1|M1|X|NONCUM)$/)
  // "X" alone isn't a code; only strip it when something comes before it
  if (em && s.length > em[1].length) { emergency = true; s = s.slice(0, -em[1].length) }
  let region: "S" | "C" | null = null
  if (/^[SC]/.test(s) && s.length > 1) { region = s[0] as "S" | "C"; s = s.slice(1) }
  let kind: CodeKind, taxFree: number | null = null
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d{1,5})([LMNT])$/))) { kind = m[2] as CodeKind; taxFree = Number(m[1]) * 10 }
  else if (s === "0T") kind = "0T"
  else if (s === "BR" || s === "NT") kind = s
  else if ((m = s.match(/^D([0-3])$/))) {
    if (m[1] !== "0" && m[1] !== "1" && region !== "S") return null
    kind = `D${m[1]}` as CodeKind
  }
  else if (/^K\d{1,5}$/.test(s)) kind = "K"
  else return null
  const code = `${region || ""}${s}${emergency && em ? ` ${em[1]}` : ""}`
  return { code, region, kind, taxFree, emergency }
}

const SCOT_D: Record<string, string> = { D0: "the intermediate rate", D1: "the higher rate", D2: "the advanced rate", D3: "the top rate" }
const RUK_D: Record<string, string> = { D0: "the higher rate", D1: "the additional rate" }

/** What the code means, in plain English, from GOV.UK's descriptions. */
export function explainCode(c: ParsedCode): string[] {
  const out: string[] = []
  const money = (n: number) => `£${n.toLocaleString("en-GB")}`
  switch (c.kind) {
    case "L": out.push(`L: you get the standard tax-free Personal Allowance. The number means about ${money(c.taxFree!)} of your pay from this job is tax-free this year.`); break
    case "M": out.push(`M: you’ve received 10% of your partner’s Personal Allowance (Marriage Allowance). About ${money(c.taxFree!)} of your pay from this job is tax-free.`); break
    case "N": out.push(`N: you’ve transferred 10% of your Personal Allowance to your partner (Marriage Allowance). About ${money(c.taxFree!)} of your pay from this job is tax-free.`); break
    case "T": out.push(`T: your code includes other calculations to work out your Personal Allowance. About ${money(c.taxFree!)} of your pay from this job is tax-free.`); break
    case "0T": out.push("0T: no tax-free amount from this job. Your Personal Allowance has been used up, or you started a new job and your employer doesn’t have the details they need to give you a tax code."); break
    case "BR": out.push("BR: all your pay from this job is taxed at the basic rate. It’s usually used if you have more than one job or pension."); break
    case "NT": out.push("NT: you’re not paying any tax on this income."); break
    case "K": out.push("K: you have income or deductions higher than your Personal Allowance that aren’t already being taxed (for example tax owed from an earlier year, a company car or other benefits), so your employer takes extra tax for them. They can’t take more than half of your pay before tax."); break
    default: out.push(`${c.kind}: all your pay from this job is taxed at ${(c.region === "S" ? SCOT_D : RUK_D)[c.kind]}. It’s usually used if you have more than one job or pension.`)
  }
  if (c.region === "S") out.push("S: you’re taxed at Scottish rates.")
  if (c.region === "C") out.push("C: you’re taxed at Welsh rates.")
  if (c.emergency) out.push("W1, M1 or X: you’re on an emergency tax code. Your tax is worked out on what you’re paid in that week or month only, which could mean you pay the wrong amount.")
  return out
}

export type CodeCheck = { tone: "warn" | "info"; text: string; link?: string }
/** Things worth checking about the code, given what's in their tax settings. */
export function codeChecks(c: ParsedCode, o: { scotland: boolean }): CodeCheck[] {
  const out: CodeCheck[] = []
  if (c.emergency) out.push({ tone: "warn", text: "Emergency codes are usually temporary, for example after starting a new job. HMRC can take up to 35 days to update it. If it’s been longer, check your details with HMRC. A P45 from your last job helps.", link: CODE_LINKS.emergency })
  if (c.kind === "BR" || c.kind.startsWith("D")) out.push({ tone: "info", text: "This code is usually for a second job or pension. If this is your only or main job, it may mean your tax-free allowance isn’t being used here. Check your code with HMRC.", link: CODE_LINKS.update })
  if (c.kind === "0T" && !c.emergency) out.push({ tone: "info", text: "With 0T nothing from this job is tax-free. That’s right if your allowance is used elsewhere; if not, check your code with HMRC.", link: CODE_LINKS.update })
  if (c.kind === "K") out.push({ tone: "info", text: "A K code collects tax on something else through your pay. KASA.Rx can’t see what that is, so its estimate doesn’t include it.", link: CODE_LINKS.k })
  if (c.region === "S" && !o.scotland) out.push({ tone: "warn", text: "Your code starts with S (Scottish rates), but your tax settings say you don’t live in Scotland. One of them may be wrong." })
  if (c.region !== "S" && o.scotland) out.push({ tone: "warn", text: "Your tax settings say you live in Scotland, but your code doesn’t start with S. One of them may be wrong." })
  if (c.taxFree !== null && (c.kind === "L" || c.kind === "T") && c.taxFree < 12570 && !c.emergency)
    out.push({ tone: "info", text: `Your tax-free amount here is lower than the standard £12,570. HMRC takes off things like company benefits or other income that isn’t taxed. Your Tax Code Notice or HMRC online account shows why.`, link: CODE_LINKS.update })
  return out
}

/** Whether a Self Assessment bill this size might be paid through the tax code (GOV.UK: under £3,000, with PAYE income). */
export const mightCodeOut = (bill: number, hasPaye: boolean) => hasPaye && bill > 0 && bill < 3000
