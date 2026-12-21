import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const MINUTE = 60_000
const live = { unix_seconds: [1797894000, 1797894900], price: [80, 90] }
const httpError = (status: number, headers = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { response: new Response(null, { status, headers }) })

const fetchMock = vi.fn()
let getTomorrowPrices: typeof import('../server/utils/prices').getTomorrowPrices

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-21T12:00:00Z') })
  vi.stubGlobal('$fetch', fetchMock)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.resetModules() // each test starts with an empty cache
  ;({ getTomorrowPrices } = await import('../server/utils/prices'))
})

afterEach(() => {
  fetchMock.mockReset()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('getTomorrowPrices', () => {
  it('reuses live prices for an hour', async () => {
    fetchMock.mockResolvedValue(live)
    await getTomorrowPrices()
    vi.advanceTimersByTime(59 * MINUTE)
    expect((await getTomorrowPrices()).source).toBe('live')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2 * MINUTE)
    await getTomorrowPrices()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('remembers a failure for a minute, then picks up the live prices', async () => {
    fetchMock.mockRejectedValueOnce(httpError(404)).mockResolvedValue(live)
    expect(await getTomorrowPrices()).toMatchObject({ source: 'sample', problem: expect.stringContaining('not out yet') })
    await getTomorrowPrices()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(MINUTE + 1)
    expect((await getTomorrowPrices()).source).toBe('live')
  })

  it('says the service is not working for other errors, and honours Retry-After', async () => {
    fetchMock.mockRejectedValue(httpError(429, { 'retry-after': '300' }))
    expect(await getTomorrowPrices()).toMatchObject({ source: 'sample', problem: expect.stringContaining('can’t be loaded') })
    vi.advanceTimersByTime(4 * MINUTE)
    await getTomorrowPrices()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('keeps using an older live copy for the same day if a refresh fails', async () => {
    fetchMock.mockResolvedValueOnce(live).mockRejectedValue(new Error('offline'))
    await getTomorrowPrices()
    vi.advanceTimersByTime(61 * MINUTE)
    expect((await getTomorrowPrices()).source).toBe('live')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not reuse prices once the day changes', async () => {
    fetchMock.mockResolvedValueOnce(live).mockRejectedValue(httpError(404))
    vi.setSystemTime(Date.parse('2026-12-21T22:50:00Z')) // 23:50 in Berlin
    await getTomorrowPrices()
    vi.advanceTimersByTime(15 * MINUTE)
    expect(await getTomorrowPrices()).toMatchObject({ source: 'sample', date: '2026-12-23' })
  })
})
