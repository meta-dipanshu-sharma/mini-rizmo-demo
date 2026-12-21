import samplePrices from '../../data/sample-prices.json'
import type { PriceData, PriceSlot } from '../../shared/types'
import { berlinMidnight, berlinTomorrow, toBerlinIso } from './time'

const API_URL = 'https://api.energy-charts.info/price'
const LIVE_TTL_MS = 10 * 60_000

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

/** Tomorrow's DE-LU day-ahead prices, or the sample day if they can't be fetched. */
export async function getTomorrowPrices(): Promise<PriceData> {
  const date = berlinTomorrow()
  if (cache && cache.data.date === date && cache.expires > Date.now()) return cache.data

  try {
    const response = await $fetch<EnergyChartsResponse>(API_URL, {
      query: { bzn: 'DE-LU', start: date, end: date },
      timeout: 8000,
      retry: 1,
    })
    const data: PriceData = { source: 'live', date, prices: mapPrices(response) }
    cache = { data, expires: Date.now() + LIVE_TTL_MS }
    return data
  }
  catch (error) {
    console.warn('[prices] Using sample data:', error instanceof Error ? error.message : error)
    return { source: 'sample', date, prices: sampleFor(date) }
  }
}
