import { describe, expect, it } from 'vitest'
import { mapPrices, sampleFor } from '../server/utils/prices'
import { berlinTomorrow, toBerlinIso } from '../server/utils/time'

describe('prices', () => {
  it('maps the API response to Berlin-time slots', () => {
    expect(mapPrices({ unix_seconds: [1797894000, 1797894900], price: [80.5, -2] })).toEqual([
      { start: '2026-12-22T00:00:00+01:00', end: '2026-12-22T00:15:00+01:00', eurPerMWh: 80.5 },
      { start: '2026-12-22T00:15:00+01:00', end: '2026-12-22T00:30:00+01:00', eurPerMWh: -2 },
    ])
  })

  it('rejects empty or incomplete responses so the sample is used', () => {
    expect(() => mapPrices({ unix_seconds: [], price: [] })).toThrow()
    expect(() => mapPrices({ unix_seconds: [1, 2], price: [1, null] })).toThrow()
  })

  it('moves the sample day to the requested date, in winter and summer time', () => {
    expect(sampleFor('2026-12-22')[0]!.start).toBe('2026-12-22T00:00:00+01:00')
    expect(sampleFor('2026-07-01')[0]!.start).toBe('2026-07-01T00:00:00+02:00')
    expect(sampleFor('2026-07-01').at(-1)!.end).toBe('2026-07-02T00:00:00+02:00')
  })

  it('uses the Berlin calendar day for tomorrow', () => {
    expect(berlinTomorrow(Date.parse('2026-12-21T23:30:00Z'))).toBe('2026-12-23')
    expect(toBerlinIso(Date.parse('2026-07-01T00:00:00Z'))).toBe('2026-07-01T02:00:00+02:00')
  })
})
