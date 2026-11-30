import { describe, expect, test } from 'bun:test'
import { defaultPrescription, doneResult, programEntries, toggleLevel } from '@/shared/training'

describe('editing a program by hand', () => {
  test('a row stays in one run of versions', () => {
    const all = { minLevel: 1, maxLevel: 3 }
    // An end drops that version, the middle of a run stays.
    expect(toggleLevel(all, 1)).toEqual({ minLevel: 2, maxLevel: 3 })
    expect(toggleLevel(all, 3)).toEqual({ minLevel: 1, maxLevel: 2 })
    expect(toggleLevel(all, 2)).toEqual(all)
    // Outside the run it stretches to that version (filling the gap), and the only version can't go.
    expect(toggleLevel({ minLevel: 3, maxLevel: 3 }, 1)).toEqual({ minLevel: 1, maxLevel: 3 })
    expect(toggleLevel({ minLevel: 1, maxLevel: 1 }, 2)).toEqual({ minLevel: 1, maxLevel: 2 })
    expect(toggleLevel({ minLevel: 2, maxLevel: 2 }, 2)).toEqual({ minLevel: 2, maxLevel: 2 })
  })

  test('what an added exercise starts with', () => {
    expect(defaultPrescription({ kind: 'cardio' })).toEqual({ durationMin: 30 })
    expect(defaultPrescription({ kind: 'corpo_libero', timed: true })).toMatchObject({ repsMin: 30, repsMax: 45 })
    expect(defaultPrescription({ kind: 'pesi', compound: true })).toMatchObject({ repsMin: 6, repsMax: 10, restSec: 120 })
    expect(defaultPrescription({ kind: 'pesi', compound: false })).toMatchObject({ repsMin: 12, repsMax: 15, restSec: 60 })
  })

  test('a day for one version: repeats per version are one entry, the rest after', () => {
    const rows = [
      { exerciseId: 1, minLevel: 1, maxLevel: 3 },
      { exerciseId: 2, minLevel: 3, maxLevel: 3 },
      { exerciseId: 9, minLevel: 1, maxLevel: 1 },
      { exerciseId: 9, minLevel: 2, maxLevel: 2 },
      { exerciseId: 9, minLevel: 3, maxLevel: 3 },
      { exerciseId: 3, minLevel: 2, maxLevel: 3 },
    ]
    const medio = programEntries(rows, 2)
    expect(medio.map((e) => e.members[0]!.row.exerciseId)).toEqual([1, 9, 3, 2])
    expect(medio[1]!.members).toHaveLength(3)
    expect(medio[1]!.current?.index).toBe(3)
    expect(medio[3]!.current).toBeNull()
    // Corto: the run is the short one, the medio/lungo rows trail.
    expect(programEntries(rows, 1).map((e) => [e.members[0]!.row.exerciseId, e.current?.index ?? null])).toEqual([
      [1, 0],
      [9, 2],
      [2, null],
      [3, null],
    ])
    // The same exercise twice in the same version stays two entries.
    expect(
      programEntries(
        [
          { exerciseId: 5, minLevel: 1, maxLevel: 3 },
          { exerciseId: 5, minLevel: 2, maxLevel: 3 },
        ],
        2,
      ),
    ).toHaveLength(2)
  })
})

describe('a finished exercise in short', () => {
  test('sets, loads and what moved since the last time', () => {
    const s = (reps: number, loadKg: number | null) => ({ reps, loadKg })
    expect(doneResult('pesi', false, [s(10, 40), s(10, 40), s(9, 40)], [s(10, 37.5), s(10, 37.5), s(10, 37.5)])).toEqual({
      kind: 'reps',
      reps: [10, 10, 9],
      loads: [40],
      total: 29,
      volume: 1160,
      delta: { load: 2.5 },
    })
    // Same load: the reps in total.
    expect(doneResult('pesi', false, [s(10, 40), s(10, 40)], [s(8, 40), s(9, 40)]).delta).toEqual({ reps: 3 })
    expect(doneResult('pesi', false, [s(10, 40)], [s(10, 40)]).delta).toBeNull()
    expect(doneResult('corpo_libero', false, [s(12, null), s(12, null)]).delta).toBeNull()
    expect(doneResult('corpo_libero', true, [s(45, null), s(40, null)], [s(40, null), s(40, null)])).toEqual({
      kind: 'hold',
      secs: [45, 40],
      total: 85,
      delta: { secs: 5 },
    })
    expect(doneResult('cardio', false, [{ reps: null, loadKg: null, durationMin: 25, distanceKm: 4.2, avgHr: 152 }])).toEqual({
      kind: 'cardio',
      minutes: 25,
      km: 4.2,
      avgHr: 152,
    })
  })
})
