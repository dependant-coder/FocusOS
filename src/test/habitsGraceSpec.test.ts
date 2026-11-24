import { describe, it, expect } from 'vitest'
import { currentStreak, longestStreak } from '../lib/habits'
import { addDaysLocal } from '../lib/dates'

const TODAY = '2026-11-24'
const daily = (created: string) => ({ frequency: 'daily', created_at: `${created}T08:00:00Z` })

/** Every day in [from, to] except those listed. */
function days(from: string, to: string, except: string[] = []): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDaysLocal(d, 1)) if (!except.includes(d)) out.push(d)
  return out
}

describe('forgiving streaks: grace is per rolling 7-day window, not once per streak', () => {
  it('two misses 19 days apart are both forgiven with graceDays = 1', () => {
    const habit = daily('2026-01-01')
    const done = days('2026-01-01', TODAY, ['2026-11-01', '2026-11-20'])
    const r = currentStreak(habit, done, TODAY, { graceDays: 1 })
    expect(r.streak).toBe(326) // 328 days since Jan 1, minus the 2 forgiven misses
    expect(r.graceUsed).toBe(2)
  })

  it('two misses inside the same 7 days break the streak with graceDays = 1 ("never miss twice")', () => {
    const habit = daily('2026-01-01')
    const done = days('2026-01-01', TODAY, ['2026-11-18', '2026-11-20'])
    const r = currentStreak(habit, done, TODAY, { graceDays: 1 })
    expect(r.streak).toBe(5) // 24,23,22,21 | 20 forgiven | 19 ; the miss on 18 breaks it
    expect(r.graceUsed).toBe(1)
  })

  it('graceDays = 2 forgives both misses in the same week', () => {
    const habit = daily('2026-01-01')
    const done = days('2026-01-01', TODAY, ['2026-11-18', '2026-11-20'])
    const r = currentStreak(habit, done, TODAY, { graceDays: 2 })
    expect(r.streak).toBe(326)
    expect(r.graceUsed).toBe(2)
  })

  it('graceDays = 0 is strict', () => {
    const habit = daily('2026-01-01')
    const done = days('2026-01-01', TODAY, ['2026-11-20'])
    const r = currentStreak(habit, done, TODAY, { graceDays: 0 })
    expect(r.streak).toBe(4)
    expect(r.graceUsed).toBe(0)
  })

  it('today still pending and yesterday missed: the earlier streak is kept (grace pending), not shown as 0', () => {
    const habit = daily('2026-11-04')
    const done = days('2026-11-04', '2026-11-22') // 19 days, yesterday (23rd) missed, today (24th) not done yet
    const r = currentStreak(habit, done, TODAY, { graceDays: 1 })
    expect(r.streak).toBe(19)
    expect(r.graceUsed).toBe(1)
  })

  it('a habit with no completions never reports grace or a streak', () => {
    const habit = daily('2026-11-20')
    const r = currentStreak(habit, [], TODAY, { graceDays: 1 })
    expect(r).toEqual({ streak: 0, graceUsed: 0 })
  })

  it('a forgiven miss at the far end of the chain (nothing completed before it) is not counted as grace used', () => {
    const habit = daily('2026-11-01')
    const done = ['2026-11-23', TODAY] // 22nd missed, everything earlier missed too
    const r = currentStreak(habit, done, TODAY, { graceDays: 1 })
    expect(r.streak).toBe(2)
    expect(r.graceUsed).toBe(0)
  })

  it('longestStreak honours graceDays (5th argument)', () => {
    const habit = daily('2026-10-01')
    const done = days('2026-10-01', '2026-10-21', ['2026-10-11']) // 10 done, 1 miss, 10 done
    expect(longestStreak(habit, done, '2026-10-01', '2026-10-21', { graceDays: 0 })).toBe(10)
    expect(longestStreak(habit, done, '2026-10-01', '2026-10-21', { graceDays: 1 })).toBe(20)
  })
})
