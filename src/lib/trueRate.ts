// The True Rate: what a shift really pays per hour once the journey is counted. Travel time isn't paid and
// travel costs come out of the pay; expected service fees (Pharmacy First, flu jabs…) can add to it.
// Figures before tax. The pay and hours come from the shift; everything else is the person's own estimate.
import { mileageRates, type Vehicle } from "./model"

export type TrueRateInput = {
  /** £ for the shift. */
  pay: number
  /** Paid hours. */
  hours: number
  /** £ there and back (fuel, parking, fares). */
  travelCost: number
  /** Minutes there and back. */
  travelMins: number
  /** £ expected from services on top of the pay. */
  bonus: number
}

export function trueRate(i: TrueRateInput) {
  const pay = Math.max(0, i.pay), hours = Math.max(0, i.hours)
  const cost = Math.max(0, i.travelCost), mins = Math.max(0, i.travelMins), bonus = Math.max(0, i.bonus)
  const advertised = hours > 0 ? pay / hours : 0
  const takings = pay + bonus - cost
  const time = hours + mins / 60
  const perHour = time > 0 ? takings / time : 0
  return { advertised, takings, time, perHour, diff: perHour - advertised }
}

/** The tax year (by its starting year) a date falls in. */
const taxYearOf = (date: string) => { const y = Number(date.slice(0, 4)); return date.slice(5) >= "04-06" ? y : y - 1 }

/** A starting estimate for driving costs there and back: HMRC's approved mileage rate for the first 10,000
 * business miles, which is set to cover the running costs of a vehicle. Null when it doesn't apply. */
export function mileageEstimate(milesOneWay: number | null | undefined, vehicle: Vehicle, date: string) {
  if (!milesOneWay || milesOneWay <= 0) return null
  const rate = mileageRates(vehicle, taxYearOf(date)).first
  if (!rate) return null
  return { rate, cost: Math.round(milesOneWay * 2 * rate * 100) / 100 }
}
