/** When FX is closed. Pure functions; times are epoch ms. */

const H = 3600_000
/**
 * Full-day FX holidays: 25 Dec and 1 Jan. Trading stops at 22:00Z the evening before and resumes
 * 22:00Z on the day, or Sunday if the day is a Friday (1 h margin at the reopen, as for weekends).
 * Keep in step with private.fx_holiday() in the database, which mutes the matching notifications.
 */
export function fxHoliday(t: number): { name: string; friday: boolean } | null {
  const y = new Date(t).getUTCFullYear()
  for (const [year, month, name] of [[y, 11, 'Christmas Day'], [y, 0, "New Year's Day"], [y + 1, 0, "New Year's Day"]] as const) {
    const day = Date.UTC(year, month, month === 11 ? 25 : 1)
    const friday = new Date(day).getUTCDay() === 5
    if (t >= day - 2 * H && t < day + (friday ? 48 + 23 : 23) * H) return { name, friday }
  }
  return null
}

/** FX closes Friday ~22:00Z and reopens Sunday ~22:00Z; keep a 1 h margin either side. */
function weekend(t: number): boolean {
  const d = new Date(t)
  const day = d.getUTCDay()
  const hr = d.getUTCHours() + d.getUTCMinutes() / 60
  return (day === 5 && hr >= 21) || day === 6 || (day === 0 && hr < 23)
}

export const fxClosed = (t: number): boolean => weekend(t) || fxHoliday(t) !== null

/** "Christmas Day. FX reopens Monday morning KL. …" for the closed-market card. */
export function closedNote(t: number): string {
  const h = fxHoliday(t)
  const when = weekend(t) || h?.friday ? 'Monday' : 'tomorrow'
  return `${h ? h.name + '. ' : ''}FX reopens ${when} morning KL. The next Asian day starts then.`
}
