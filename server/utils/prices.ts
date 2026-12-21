import samplePrices from '../../data/sample-prices.json'
import type { PriceData, PriceSlot } from '../../shared/types'
import { berlinMidnight, berlinTomorrow, toBerlinIso } from './time'

const API_URL = 'https://api.energy-charts.info/price'
const LIVE_TTL_MS = 60 * 60_000 // 1 hour
// The API allows about 2 price requests a minute, so failures are remembered too.
const FAILURE_TTL_MS = 60_000

const NOT_PUBLISHED = 'Tomorrow’s live prices are not out yet. They are usually published around 13:00 Berlin time, so please try again later.'
const NOT_WORKING = 'Live prices can’t be loaded right now. Please try again in a few minutes.'

interface EnergyChartsResponse {
  unix_seconds: number[]
  price: (number | null)[]
}

let cache: { data: PriceData, expires: number } | undefined

export function mapPrices({ unix_seconds: times, price }: EnergyChartsResponse): PriceSlot[] {
  if (!Array.isArray(times) || !Array.isArray(price) || times.length < 2 || times.length !== price.length)
    throw new Error('Unexpected or empty price response')
  const lastLength = times.at(-1)! - times.at(-2)!
  return times.map((t, i) => {
    const eurPerMWh = price[i]
    if (typeof eurPerMWh !== 'number') throw new Error('Price response has missing values')
    const end = times[i + 1] ?? t + lastLength
    return { start: toBerlinIso(t * 1000), end: toBerlinIso(end * 1000), eurPerMWh }
  })
}

/** The sample file is one generic day, so move it onto the requested date. */
export function sampleFor(date: string): PriceSlot[] {
  const shift = berlinMidnight(date) - Date.parse(samplePrices[0]!.start)
  return samplePrices.map(s => ({
    start: toBerlinIso(Date.parse(s.start) + shift),
    end: toBerlinIso(Date.parse(s.end) + shift),
    eurPerMWh: s.eurPerMWh,
  }))
}

/** Tomorrow's DE-LU day-ahead prices, or the sample day and a reason if they can't be fetched. */
export async function getTomorrowPrices(): Promise<PriceData> {
  const date = berlinTomorrow()
  const cached = cache?.data.date === date ? cache : undefined
  if (cached && cached.expires > Date.now()) return cached.data

  try {
    const response = await $fetch<EnergyChartsResponse>(API_URL, {
      query: { bzn: 'DE-LU', start: date, end: date },
      timeout: 8000,
      retry: false,
    })
    return remember({ source: 'live', date, prices: mapPrices(response) }, LIVE_TTL_MS)
  }
  catch (error) {
    console.warn('[prices] Fetch failed:', error instanceof Error ? error.message : error)
    // Published prices don't change, so an older live copy for the same day is still good.
    if (cached?.data.source === 'live') return remember(cached.data, FAILURE_TTL_MS)

    const { status, headers } = (error as { response?: Response }).response ?? {}
    const retryAfterMs = Number(headers?.get('retry-after')) * 1000 || 0
    return remember({
      source: 'sample',
      date,
      prices: sampleFor(date),
      problem: status === 404 ? NOT_PUBLISHED : NOT_WORKING,
    }, Math.max(FAILURE_TTL_MS, retryAfterMs))
  }
}

function remember(data: PriceData, ttlMs: number): PriceData {
  cache = { data, expires: Date.now() + ttlMs }
  return data
}
