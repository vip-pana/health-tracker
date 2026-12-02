import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { app } from '@/server/app'
import { db } from '@/server/db/client'
import { plans, products } from '@/server/db/schema'
import { shopAmount } from '@/shared/shopping'
import { serverToday } from '@/server/profile'

const req = (method: string, path: string, body?: unknown) =>
  app.request(`/api/plans${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T

let pasta: number
let tonno: number

beforeEach(() => {
  pasta = db.insert(products).values({ name: 'Pasta', kcal: 350, protein: 12, carbs: 70, fat: 2 }).returning().get().id
  tonno = db.insert(products).values({ name: 'Tonno', kcal: 200, protein: 25, carbs: 0, fat: 10 }).returning().get().id
})

afterEach(() => {
  db.delete(plans).run()
  db.delete(products).run()
})

type Full = {
  plan: { id: number; isActive: boolean }
  slots: { slot: string; options: { id: number; name: string; totals: { kcal: number }; items: unknown[] }[] }[]
  schedule: { weekday: number; mealSlot: string; mealOptionId: number }[]
}

describe('plans API', () => {
  test('first plan is active; options carry computed totals', async () => {
    const plan = await json<{ id: number; isActive: boolean }>(req('POST', '', { name: 'Autunno' }))
    expect(plan.isActive).toBe(true)

    const res = await req('POST', `/${plan.id}/options`, {
      mealSlot: 'pranzo',
      name: 'A — pasta e tonno',
      items: [
        { productId: pasta, quantity: 80 },
        { productId: tonno, quantity: 50 },
      ],
    })
    expect(res.status).toBe(201)

    const full = await json<Full>(req('GET', '/active'))
    const lunch = full.slots.find((s) => s.slot === 'pranzo')!.options[0]!
    expect(lunch.totals.kcal).toBe(380)
    expect(lunch.items).toHaveLength(2)
  })

  test('activate switches the single active plan; deleting it promotes another', async () => {
    const a = await json<{ id: number }>(req('POST', '', { name: 'A' }))
    const b = await json<{ id: number; isActive: boolean }>(req('POST', '', { name: 'B' }))
    expect(b.isActive).toBe(false)
    await req('POST', `/${b.id}/activate`)
    expect((await json<Full>(req('GET', '/active'))).plan.id).toBe(b.id)
    await req('DELETE', `/${b.id}`)
    expect((await json<Full>(req('GET', '/active'))).plan.id).toBe(a.id)
  })

  test('the list puts the active plan first, each with its options and kcal a day', async () => {
    const old = await json<{ id: number }>(req('POST', '', { name: 'Vecchio' }))
    const now = await json<{ id: number }>(req('POST', '', { name: 'Nuovo' }))
    await req('POST', `/${now.id}/options`, { mealSlot: 'pranzo', name: 'Pasta', items: [{ productId: pasta, quantity: 100 }] })
    await req('POST', `/${now.id}/options`, { mealSlot: 'pranzo', name: 'Tonno', items: [{ productId: tonno, quantity: 100 }] })
    await req('POST', `/${now.id}/options`, { mealSlot: 'cena', name: 'Tonno', items: [{ productId: tonno, quantity: 50 }] })
    await req('POST', `/${now.id}/activate`)

    const list = await json<{ id: number; isActive: boolean; options: number; kcalMin: number; kcalMax: number }[]>(req('GET', ''))
    // Lunch 200–350, dinner 100.
    expect(list[0]).toMatchObject({ id: now.id, isActive: true, options: 3, kcalMin: 300, kcalMax: 450 })
    expect(list[1]).toMatchObject({ id: old.id, isActive: false, options: 0, kcalMin: 0, kcalMax: 0 })
  })

  test('activating a plan dates it, and its weeks can change with the name', async () => {
    const today = serverToday()
    const a = await json<{ id: number; activeSince: string | null }>(req('POST', '', { name: 'A' }))
    expect(a.activeSince).toBe(today)
    const b = await json<{ id: number }>(req('POST', '', { name: 'B', weeks: 6 }))
    await req('POST', `/${b.id}/activate`)
    // Activating it again does not restart its weeks.
    await req('POST', `/${b.id}/activate`)
    type Row = { id: number; isActive: boolean; weeks: number | null; activeSince: string | null; activeUntil: string | null }
    const list = await json<Row[]>(req('GET', ''))
    expect(list.find((p) => p.id === b.id)).toMatchObject({ isActive: true, weeks: 6, activeSince: today, activeUntil: null })
    expect(list.find((p) => p.id === a.id)).toMatchObject({ isActive: false, activeUntil: today })
    await req('PUT', `/${b.id}`, { name: 'B', weeks: 8 })
    await req('PUT', `/${b.id}`, { name: 'B bis' })
    expect((await json<Row[]>(req('GET', ''))).find((p) => p.id === b.id)).toMatchObject({ weeks: 8 })
  })

  test('update items, duplicate, schedule cells', async () => {
    const plan = await json<{ id: number }>(req('POST', '', { name: 'P' }))
    const opt = await json<{ id: number }>(req('POST', `/${plan.id}/options`, { mealSlot: 'cena', name: 'Tonno' }))
    await req('PUT', `/options/${opt.id}`, { name: 'Tonno e pasta', items: [{ productId: tonno, quantity: 100 }] })
    const copy = await json<{ id: number }>(req('POST', `/options/${opt.id}/duplicate`))

    expect((await req('PUT', `/${plan.id}/schedule`, { weekday: 1, mealSlot: 'cena', mealOptionId: copy.id })).status).toBe(200)
    // Overwrites the same cell.
    await req('PUT', `/${plan.id}/schedule`, { weekday: 1, mealSlot: 'cena', mealOptionId: opt.id })
    // An option of another slot is refused.
    expect((await req('PUT', `/${plan.id}/schedule`, { weekday: 2, mealSlot: 'pranzo', mealOptionId: opt.id })).status).toBe(400)

    const full = await json<Full>(req('GET', `/${plan.id}`))
    const dinners = full.slots.find((s) => s.slot === 'cena')!.options
    expect(dinners.map((o) => o.name).sort()).toEqual(['Tonno e pasta', 'Tonno e pasta (copia)'])
    expect(dinners.every((o) => o.totals.kcal === 200)).toBe(true)
    expect(full.schedule).toEqual([{ weekday: 1, mealSlot: 'cena', mealOptionId: opt.id }])

    await req('PUT', `/${plan.id}/schedule`, { weekday: 1, mealSlot: 'cena', mealOptionId: null })
    expect((await json<Full>(req('GET', `/${plan.id}`))).schedule).toEqual([])
  })

  test('validation', async () => {
    expect((await req('POST', '', { name: '  ' })).status).toBe(400)
    const plan = await json<{ id: number }>(req('POST', '', { name: 'P' }))
    expect((await req('POST', `/${plan.id}/options`, { mealSlot: 'brunch', name: 'x' })).status).toBe(400)
    expect((await req('POST', `/${plan.id}/options`, { mealSlot: 'cena', name: 'x', items: [{ productId: 999999, quantity: 1 }] })).status).toBe(400)
    expect(await json(req('GET', '/active'))).not.toBeNull()
  })

  test('shopping list sums the scheduled meals of the chosen days', async () => {
    const plan = await json<{ id: number }>(req('POST', '', { name: 'Spesa' }))
    const items = [
      { productId: pasta, quantity: 80 },
      { productId: tonno, quantity: 50 },
    ]
    const o = await json<{ id: number }>(req('POST', `/${plan.id}/options`, { mealSlot: 'pranzo', name: 'Pasta e tonno', items }))
    for (const weekday of [1, 2, 3]) await req('PUT', `/${plan.id}/schedule`, { weekday, mealSlot: 'pranzo', mealOptionId: o.id })

    type List = { meals: number; aisles: { name: string; lines: { name: string; need: number }[] }[] }
    const week = await json<List>(req('GET', `/${plan.id}/shopping`))
    expect(week.meals).toBe(3)
    const lines = week.aisles.flatMap((a) => a.lines)
    expect(lines.find((l) => l.name === 'Pasta')).toMatchObject({ need: 240 })
    expect(lines.find((l) => l.name === 'Tonno')).toMatchObject({ need: 150 })

    const tail = await json<List>(req('GET', `/${plan.id}/shopping?days=3,4,5,6,7`))
    expect(tail.meals).toBe(1)
    expect(tail.aisles.flatMap((a) => a.lines).find((l) => l.name === 'Tonno')?.need).toBe(50)
  })

  test('shopping amounts: pieces for counted foods, rounded weights otherwise', () => {
    expect(shopAmount(330, { baseUnit: 'g', pieceLabel: 'uovo', pieceSize: 55 })).toBe('6 uova')
    expect(shopAmount(180, { baseUnit: 'g', pieceLabel: 'mela', pieceSize: 180 })).toBe('1 mela')
    expect(shopAmount(173, { baseUnit: 'g', pieceLabel: null, pieceSize: null })).toBe('180 g')
    expect(shopAmount(1210, { baseUnit: 'g', pieceLabel: 'fetta', pieceSize: 40 })).toBe('1,25 kg')
    expect(shopAmount(1400, { baseUnit: 'ml', pieceLabel: null, pieceSize: null })).toBe('1,4 l')
    expect(shopAmount(1210, { baseUnit: 'g', pieceLabel: null, pieceSize: null }, 'en-GB')).toBe('1.25 kg')
  })
})
