/**
 * `checkIn`/`checkOut` are the booked reservation; `actualCheckIn`/`actualCheckOut`
 * are optional and record what really happened. Anything that treats an
 * accommodation's check-in as "when the stay started" (nights, date ranges,
 * calendars, map popups) should read through these helpers rather than the raw
 * `checkIn`/`checkOut` fields, so a filled-in actual date takes over automatically.
 *
 * Mirrors `effective_checkin`/`effective_checkout` in the backend's `canonical.py`.
 */
interface StayDates {
  checkIn?: string
  checkOut?: string
  actualCheckIn?: string
  actualCheckOut?: string
}

export function effectiveCheckIn(acc: StayDates): string {
  return acc.actualCheckIn || acc.checkIn || ''
}

export function effectiveCheckOut(acc: StayDates): string {
  return acc.actualCheckOut || acc.checkOut || ''
}

/** Whole nights between the effective check-in and check-out, 0 if either is missing. */
export function accommodationNights(acc: StayDates): number {
  const checkIn = effectiveCheckIn(acc)
  const checkOut = effectiveCheckOut(acc)
  if (!checkIn || !checkOut) return 0
  const ms = new Date(checkOut.slice(0, 10)).getTime() - new Date(checkIn.slice(0, 10)).getTime()
  return Math.max(0, Math.round(ms / 86400000))
}
