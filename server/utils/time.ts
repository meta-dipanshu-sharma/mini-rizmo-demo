const berlin = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'longOffset',
})

/** Epoch ms -> "2026-12-22T00:15:00+01:00" in Europe/Berlin. */
export function toBerlinIso(ms: number): string {
  const p = Object.fromEntries(berlin.formatToParts(ms).map(x => [x.type, x.value]))
  const offset = p.timeZoneName!.replace('GMT', '') || '+00:00'
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${offset}`
}

/** Tomorrow's calendar date in Europe/Berlin, as YYYY-MM-DD. */
export function berlinTomorrow(nowMs = Date.now()): string {
  const day = new Date(`${toBerlinIso(nowMs).slice(0, 10)}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}

/** Epoch ms of local midnight in Berlin on the given date (CET or CEST). */
export function berlinMidnight(date: string): number {
  const cest = Date.parse(`${date}T00:00:00+02:00`)
  return toBerlinIso(cest).startsWith(`${date}T00:00`) ? cest : Date.parse(`${date}T00:00:00+01:00`)
}
