// The KASA.Rx brand: name, mark and wordmark, used everywhere the site names itself.
import { cn } from "@/lib/utils"
import { useFestive } from "./Festive"

export const BRAND = "KASA.Rx"
export const TAGLINE = "The operating and financial management platform for pharmacy services"
export const CONTACT_EMAIL = "admin@kasarx.co.uk"
/** The Google account the admin sends outbox emails (invoices and follow-ups for people without Gmail) from. */
export const SEND_AS = "admin@kasarx.co.uk"
export const PRIVACY_URL = `${import.meta.env.BASE_URL}privacy.html`
export const TERMS_URL = `${import.meta.env.BASE_URL}terms.html`

/** The KASA.Rx mark (navy and teal) on a light tile, so it reads well in light and dark mode. */
export function Mark({ size = "md" }: { size?: "md" | "lg" }) {
  const xmas = useFestive()
  return (
    <span aria-hidden className={cn("relative flex flex-none items-center justify-center rounded-lg bg-[#F4F4F2]", size === "lg" ? "size-11 p-1.5" : "size-9 p-[5px]")}>
      <img src={`${import.meta.env.BASE_URL}logo-mark.svg`} alt="" className="size-full" />
      {/* In the Christmas season, a little Santa hat on the corner of the tile */}
      {xmas && (
        <svg viewBox="0 0 40 32" className={cn("pointer-events-none absolute -right-2.5 -top-3 rotate-[18deg]", size === "lg" ? "w-7" : "w-6")}>
          <path d="M5 25 Q9 6 24 5 Q33 5 37 13 L33 15 Q29 10 25 11 Q31 15 31 25 Z" fill="#E23D50" />
          <rect x="3" y="22" width="30" height="7" rx="3.5" fill="#FFF7EC" />
          <circle cx="35.5" cy="14" r="3.8" fill="#FFF7EC" />
        </svg>
      )}
    </span>
  )
}

/** Mark + "KASA.Rx", with the tagline underneath when asked for. */
export function Wordmark({ size = "md", tagline = false, wrap = false, as: Tag = "span" }: { size?: "md" | "lg"; tagline?: boolean; wrap?: boolean; as?: "span" | "h1" }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Mark size={size} />
      <span className="min-w-0 text-left">
        <Tag className={cn("block font-display font-medium leading-tight", size === "lg" ? "text-[20px]" : "text-[17px]")}>
          KASA<span className="text-brand-teal">.Rx</span>
        </Tag>
        {tagline && <span className={cn("block text-[12px] text-muted-foreground", wrap ? "leading-snug" : "truncate leading-tight")}>{TAGLINE}</span>}
      </span>
    </span>
  )
}
