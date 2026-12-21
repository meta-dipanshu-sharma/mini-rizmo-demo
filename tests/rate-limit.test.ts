import { describe, expect, it } from 'vitest'
import { MAX_QUESTIONS, useQuestion } from '../server/utils/rateLimit'

const MINUTE = 60_000

describe('useQuestion', () => {
  it('allows the limit, then says how long to wait', () => {
    for (let i = 0; i < MAX_QUESTIONS; i++) expect(useQuestion('a', i * MINUTE)).toBe(0)
    expect(useQuestion('a', 10 * MINUTE)).toBe(50 * 60)
  })

  it('counts each visitor separately', () => {
    for (let i = 0; i < MAX_QUESTIONS; i++) useQuestion('b', 0)
    expect(useQuestion('b', 1)).toBeGreaterThan(0)
    expect(useQuestion('c', 1)).toBe(0)
  })

  it('frees a question an hour after it was asked, and refused tries do not extend the wait', () => {
    for (let i = 0; i < MAX_QUESTIONS; i++) useQuestion('d', i * MINUTE)
    expect(useQuestion('d', 59 * MINUTE)).toBe(60)
    expect(useQuestion('d', 60 * MINUTE)).toBe(0)
    expect(useQuestion('d', 60 * MINUTE)).toBe(60)
  })
})
