import { describe, expect, it } from 'vitest'
import samplePrices from '../data/sample-prices.json'
import { findCheapestWindow } from '../server/utils/optimiser'
import type { PriceSlot } from '../shared/types'

const at = (minutes: number) =>
  new Date(Date.UTC(2026, 11, 22) + minutes * 60_000).toISOString().slice(0, 19) + '+01:00'

const slots = (values: number[], minutes = 15): PriceSlot[] =>
  values.map((eurPerMWh, i) => ({ start: at(i * minutes), end: at((i + 1) * minutes), eurPerMWh }))

describe('findCheapestWindow', () => {
  it('finds the cheapest contiguous window and the saving against starting now', () => {
    const prices = slots([100, 100, 100, 100, 40, 20, 20, 40, 100, 100, 100, 100])
    expect(findCheapestWindow(
      { loadKw: 1000, durationHours: 1, earliestStart: at(0), deadline: at(180) }, prices,
    )).toEqual({
      feasible: true, start: at(60), end: at(120), costEur: 30, costIfStartNowEur: 100, savingsEur: 70,
    })
  })

  it('refuses a deadline that cannot be met and names the earliest possible finish', () => {
    const result = findCheapestWindow(
      { loadKw: 500, durationHours: 2, earliestStart: at(0), deadline: at(60) }, slots(Array(96).fill(50)),
    )
    expect(result).toEqual({ feasible: false, reason: expect.stringContaining('earliest possible finish is 2026-12-22 02:00') })
  })

  it('can use the very last window, ending exactly on the deadline and the end of the data', () => {
    const prices = slots([90, 90, 90, 90, 90, 90, 10, 10])
    expect(findCheapestWindow(
      { loadKw: 1000, durationHours: 0.5, earliestStart: at(0), deadline: at(120) }, prices,
    )).toMatchObject({ feasible: true, start: at(90), end: at(120), costEur: 5 })
  })

  it('accepts a window that exactly fills the allowed time, with zero savings', () => {
    expect(findCheapestWindow(
      { loadKw: 1000, durationHours: 1, earliestStart: at(30), deadline: at(90) }, slots(Array(8).fill(80)),
    )).toMatchObject({ feasible: true, start: at(30), end: at(90), savingsEur: 0 })
  })

  it('never uses a cheaper slot outside the constraints', () => {
    const prices = slots([1, 90, 80, 70, 90, 1])
    expect(findCheapestWindow(
      { loadKw: 1000, durationHours: 0.25, earliestStart: at(10), deadline: at(80) }, prices,
    )).toMatchObject({ feasible: true, start: at(45), end: at(60) })
  })

  it('detects hourly slots', () => {
    expect(findCheapestWindow(
      { loadKw: 2000, durationHours: 2, earliestStart: at(0), deadline: at(300) }, slots([100, 80, 30, 40, 90], 60),
    )).toMatchObject({ feasible: true, start: at(120), end: at(240), costEur: 140, costIfStartNowEur: 360 })
  })

  it('charges only the used part of the last slot', () => {
    expect(findCheapestWindow(
      { loadKw: 1000, durationHours: 1.5, earliestStart: at(0), deadline: at(90) }, slots([100, 60], 60),
    )).toMatchObject({ feasible: true, end: at(90), costEur: 130 })
  })

  it('handles negative prices', () => {
    expect(findCheapestWindow(
      { loadKw: 1000, durationHours: 1, earliestStart: at(0), deadline: at(180) }, slots([20, -30, 10], 60),
    )).toMatchObject({ costEur: -30, costIfStartNowEur: 20, savingsEur: 50 })
  })

  it('does not bridge gaps in the price data', () => {
    const prices = slots([50, 50, 1, 50, 50, 50]).filter((_, i) => i !== 2)
    expect(findCheapestWindow(
      { loadKw: 1000, durationHours: 0.75, earliestStart: at(0), deadline: at(90) }, prices,
    )).toMatchObject({ feasible: true, start: at(45) })
  })

  it.each([
    ['load', { loadKw: 0 }],
    ['duration', { durationHours: -1 }],
    ['deadline', { deadline: at(0) }],
    ['date', { deadline: 'soon' }],
  ])('rejects an invalid %s', (_, override) => {
    expect(findCheapestWindow(
      { loadKw: 100, durationHours: 1, earliestStart: at(0), deadline: at(120), ...override }, slots(Array(8).fill(50)),
    ).feasible).toBe(false)
  })

  it('works on the bundled sample day', () => {
    expect(samplePrices).toHaveLength(96)
    const result = findCheapestWindow({
      loadKw: 500, durationHours: 4, earliestStart: samplePrices[0]!.start, deadline: samplePrices[95]!.end,
    }, samplePrices)
    expect(result.feasible && result.savingsEur >= 0).toBe(true)
  })
})
