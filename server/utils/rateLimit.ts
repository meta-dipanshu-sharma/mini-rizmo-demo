export const MAX_QUESTIONS = 5
const WINDOW_MS = 60 * 60_000 // 1 hour

/** When each visitor asked their recent questions. Kept in memory, so each server instance counts separately. */
const recent = new Map<string, number[]>()

/** Counts one question. Returns 0 if it is allowed, or how many seconds to wait if it is not. */
export function useQuestion(visitor: string, now = Date.now()): number {
  for (const [key, times] of recent) {
    const active = times.filter(t => t > now - WINDOW_MS)
    if (active.length) recent.set(key, active)
    else recent.delete(key)
  }
  const times = recent.get(visitor) ?? []
  if (times.length >= MAX_QUESTIONS) return Math.ceil((times[0]! + WINDOW_MS - now) / 1000)
  recent.set(visitor, [...times, now])
  return 0
}
