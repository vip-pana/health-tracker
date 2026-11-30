import { describe, expect, test } from 'bun:test'
import { addDays, addMonths, dailyRange, daysIn, macrosFor, mondayOf, monthEnd, monthOf, rankOptions, sumMacros, weekdayOf } from '@/shared/nutrition'

describe('nutrition helpers', () => {
  test('macros scale from per-100 values and sum', () => {
    const m = macrosFor({ kcal: 359, protein: 12.5, carbs: 71, fat: 2 }, 80)
    expect(m).toEqual({ kcal: 287.2, protein: 10, carbs: 56.8, fat: 1.6 })
    expect(sumMacros([m, m]).kcal).toBe(574.4)
  })

  test('dates: ISO weekday, monday, add days across months', () => {
    expect(weekdayOf('2026-10-26')).toBe(1)
    expect(weekdayOf('2026-11-01')).toBe(7)
    expect(mondayOf('2026-11-01')).toBe('2026-10-26')
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
  })

  test('dates: months and day counts', () => {
    expect(monthOf('2026-11-20')).toBe('2026-11-01')
    expect(monthEnd('2026-11-20')).toBe('2026-11-30')
    expect(monthEnd('2028-02-03')).toBe('2028-02-29')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01')
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-01')
    expect(daysIn('2026-10-26', '2026-11-01')).toBe(7)
    expect(daysIn('2026-11-01', '2026-11-30')).toBe(30)
  })

  test('daily range ignores empty slots', () => {
    const range = dailyRange([
      {
        slot: 'colazione',
        options: [
          { id: 1, kcal: 300 },
          { id: 2, kcal: 400 },
        ],
      },
      { slot: 'pranzo', options: [{ id: 3, kcal: 600 }] },
      { slot: 'cena', options: [] },
    ])
    expect(range).toEqual({ min: 900, max: 1000 })
  })

  test('ranking: closest to the slot share first, flags options that break the target', () => {
    const ranked = rankOptions(1000, [
      {
        slot: 'pranzo',
        options: [
          { id: 1, kcal: 900 },
          { id: 2, kcal: 500 },
        ],
      },
      {
        slot: 'cena',
        options: [
          { id: 3, kcal: 400 },
          { id: 4, kcal: 800 },
        ],
      },
    ])
    // Shares: pranzo 700/1300 of 1000 ≈ 538, cena ≈ 462.
    expect(ranked.get('pranzo')!.map((o) => o.id)).toEqual([2, 1])
    expect(ranked.get('cena')!.map((o) => o.id)).toEqual([3, 4])
    // 900 + lightest dinner 400 > 1000.
    expect(ranked.get('pranzo')!.find((o) => o.id === 1)!.exceeds).toBe(true)
    expect(ranked.get('cena')!.find((o) => o.id === 4)!.exceeds).toBe(true)
    expect(ranked.get('cena')!.find((o) => o.id === 3)!.exceeds).toBe(false)
  })
})

import { movingAverage, onTarget } from '@/shared/stats'

describe('stats', () => {
  test('moving average uses calendar days, tolerating gaps', () => {
    const avg = movingAverage([
      { date: '2026-10-01', value: 80 },
      { date: '2026-10-03', value: 82 },
      { date: '2026-10-07', value: 81 },
      { date: '2026-10-08', value: 79 },
    ])
    expect(avg.map((a) => a.value)).toEqual([80, 81, 81, 80.67])
  })

  test('on target within ±10%', () => {
    expect(onTarget(2150, 2000)).toBe(true)
    expect(onTarget(2250, 2000)).toBe(false)
  })
})
