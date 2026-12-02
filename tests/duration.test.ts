import { describe, expect, test } from 'bun:test'
import { durationOf } from '@/shared/duration'

describe('durationOf', () => {
  test('counts the weeks from the start and ends after the last one', () => {
    // 8 weeks from Monday 2026-12-07: the last day is Sunday 2027-01-31.
    expect(durationOf('2026-12-07', 8, '2026-12-07')).toEqual({ week: 1, weeks: 8, end: '2027-01-31', daysLeft: 55, over: false, lastWeek: false })
    expect(durationOf('2026-12-07', 8, '2026-12-14')!.week).toBe(2)
  })

  test('the last seven days, the last day, and after', () => {
    expect(durationOf('2026-12-07', 2, '2026-12-14')).toMatchObject({ week: 2, daysLeft: 6, lastWeek: true, over: false })
    expect(durationOf('2026-12-07', 2, '2026-12-20')).toMatchObject({ daysLeft: 0, lastWeek: true, over: false })
    expect(durationOf('2026-12-07', 2, '2026-12-21')).toMatchObject({ week: 3, daysLeft: -1, lastWeek: false, over: true })
  })

  test('nothing to count without a start or a length', () => {
    expect(durationOf(null, 8, '2026-12-07')).toBeNull()
    expect(durationOf('2026-12-07', null, '2026-12-07')).toBeNull()
  })
})
