import type { PriceSlot, WindowRequest, WindowResult } from '../../shared/types'

const HOUR_MS = 3_600_000
const EPSILON = 1e-9

const round2 = (n: number) => Math.round(n * 100) / 100
const infeasible = (reason: string): WindowResult => ({ feasible: false, reason })
/** "2026-12-22T06:00:00+01:00" -> "2026-12-22 06:00" */
const label = (iso: string) => iso.slice(0, 16).replace('T', ' ')
const hours = (ms: number) => `${round2(ms / HOUR_MS)} h`

/**
 * Finds the cheapest contiguous run of a constant load within [earliestStart, deadline].
 *
 * Runs start on a slot boundary. If the duration is not a whole number of slots,
 * the last slot is only charged for the part that is used. Ties go to the earliest run.
 */
export function findCheapestWindow(
  { loadKw, durationHours, earliestStart, deadline }: WindowRequest,
  prices: PriceSlot[],
): WindowResult {
  const earliest = Date.parse(earliestStart)
  const latest = Date.parse(deadline)

  if (!(Number.isFinite(loadKw) && loadKw > 0)) return infeasible('The load must be greater than 0 kW.')
  if (!(Number.isFinite(durationHours) && durationHours > 0)) return infeasible('The duration must be greater than 0 hours.')
  if (Number.isNaN(earliest) || Number.isNaN(latest)) return infeasible('The earliest start or deadline is not a valid date.')
  if (latest <= earliest) return infeasible('The deadline must be after the earliest start.')
  if (!prices.length) return infeasible('No price data is available.')

  const slots = prices
    .map(p => ({ ...p, startMs: Date.parse(p.start), endMs: Date.parse(p.end) }))
    .sort((a, b) => a.startMs - b.startMs)
  const slotMs = slots[0]!.endMs - slots[0]!.startMs
  const durationMs = Math.round(durationHours * HOUR_MS)
  const slotCount = Math.ceil(durationMs / slotMs)

  let first: { cost: number } | undefined
  let best: { cost: number, start: string, end: string } | undefined
  let nearest: string | undefined // earliest possible finish when the deadline is ignored

  for (let i = 0; i + slotCount <= slots.length; i++) {
    const run = slots.slice(i, i + slotCount)
    const startMs = run[0]!.startMs
    if (startMs < earliest) continue
    // Skip windows that span missing data.
    if (run.some((s, j) => s.startMs !== startMs + j * slotMs || s.endMs - s.startMs !== slotMs)) continue

    const endMs = startMs + durationMs
    const end = isoAt(endMs, run.at(-1)!)
    nearest ??= end
    if (endMs > latest) break

    const cost = run.reduce((sum, s) => {
      const usedHours = (Math.min(s.endMs, endMs) - s.startMs) / HOUR_MS
      return sum + (loadKw / 1000) * usedHours * s.eurPerMWh
    }, 0)
    first ??= { cost }
    if (!best || cost < best.cost - EPSILON) best = { cost, start: run[0]!.start, end }
  }

  if (best && first) {
    const costEur = round2(best.cost)
    const costIfStartNowEur = round2(first.cost)
    return {
      feasible: true,
      start: best.start,
      end: best.end,
      costEur,
      costIfStartNowEur,
      savingsEur: round2(costIfStartNowEur - costEur),
    }
  }

  const need = `The run needs ${hours(durationMs)}`
  if (nearest) {
    return infeasible(
      `${need}, which does not fit between ${label(earliestStart)} and ${label(deadline)}. `
      + `With this earliest start, the earliest possible finish is ${label(nearest)}.`,
    )
  }
  return infeasible(
    `${need}, but there is no unbroken stretch of price data that long after ${label(earliestStart)}. `
    + `Prices cover ${label(slots[0]!.start)} to ${label(slots.at(-1)!.end)}.`,
  )
}

/** Formats an instant inside (or at the end of) a slot using that slot's own UTC offset. */
function isoAt(ms: number, slot: PriceSlot & { endMs: number }): string {
  if (ms === slot.endMs) return slot.end
  const offset = slot.start.match(/([+-])(\d\d):(\d\d)$/)
  if (!offset) return new Date(ms).toISOString()
  const minutes = (Number(offset[2]) * 60 + Number(offset[3])) * (offset[1] === '-' ? -1 : 1)
  return new Date(ms + minutes * 60_000).toISOString().slice(0, 19) + offset[0]
}
