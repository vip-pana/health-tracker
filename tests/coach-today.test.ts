import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { aiCalls, bodyWeights, coachChats, coachMessages, diaryDays, diaryEntries, userProfile } from '@/server/db/schema'
import { serverToday } from '@/server/profile'
import { addDays } from '@/shared/nutrition'

process.env.REGOLO_API_KEY = 'test'

let sent: { messages: { role: string; content: string }[] }[] = []
let fetchSpy: ReturnType<typeof spyOn>
beforeEach(() => {
  sent = []
  db.insert(userProfile).values({ userId: 1, birthDate: '1990-01-01', sex: 'm', heightCm: 180 }).run()
  db.insert(bodyWeights).values({ userId: 1, date: '2026-10-30', weightKg: 80 }).run()
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    sent.push(JSON.parse(String((init as RequestInit).body)))
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Ok.' } }] }))
  })
})
afterEach(() => {
  fetchSpy.mockRestore()
  for (const t of [coachMessages, coachChats, aiCalls, diaryEntries, diaryDays, userProfile, bodyWeights]) db.delete(t).run()
})

const entry = (date: string, mealSlot: 'colazione' | 'pranzo' | 'cena', label: string, kcal: number, protein: number, estimated = false) =>
  db.insert(diaryEntries).values({ userId: 1, date, mealSlot, kind: 'quick', label, kcal, protein, carbs: 0, fat: 0, estimated }).run()

// The JSON after "NAME: " in the system message.
const block = (name: string) => {
  const system = sent.at(-1)!.messages[0]!.content
  const line = system.split('\n\n').find((b) => b.startsWith(`${name}: `))!
  return JSON.parse(line.slice(name.length + 2))
}

describe('the coach knows today and the last days', () => {
  test('today meal by meal with what is left; the previous days one by one; days with nothing are left out', async () => {
    const today = serverToday()
    entry(today, 'colazione', 'Yogurt greco', 160, 17)
    entry(today, 'pranzo', 'Pasta al tonno', 520.4, 34.26)
    entry(addDays(today, -1), 'cena', 'Pizza margherita', 850, 30, true)
    await (
      await app.request('/api/coach/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'cosa mangio a cena?' }),
      })
    ).text()

    const t = block('TODAY')
    expect(t).toMatchObject({ date: today, eaten: { kcal: 680, protein: 51.3 }, skippedMeals: [] })
    expect(Object.keys(t.meals)).toEqual(['colazione', 'pranzo'])
    expect(t.meals.pranzo[0]).toMatchObject({ label: 'Pasta al tonno', kcal: 520, protein: 34.3 })
    expect(t.left.kcal).toBe(t.target.kcal - 680)
    expect(t.training).toEqual({ plannedDay: null, done: [] })

    expect(block('LAST_DAYS')).toEqual([expect.objectContaining({ date: addDays(today, -1), kcal: 850, protein: 30, estimatedKcal: 850, trained: [] })])
    expect(sent.at(-1)!.messages[0]!.content).toMatch(/^NOW: \d\d:\d\d$/m)
  })
})
