import { describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'
import { db } from '@/server/db/client'
import { exercises } from '@/server/db/schema'
import { seedExercises } from '@/server/exercise-seed'
import { findExercise, nameTokens, sameExercise, searchExercise } from '@/shared/exercise-names'

seedExercises(1)
const catalog = db.select().from(exercises).where(eq(exercises.userId, 1)).all()
const found = (line: string) => findExercise(line, catalog)?.exercise.name ?? null

describe('exercise names', () => {
  test('shorthand, accents, numbers and endings fold away; an incline angle reads as "inclinata"', () => {
    expect([...nameTokens('Spinte man. p.30° 3x6-8 90’’')]).toEqual(['spint', 'manubr', 'panc', 'inclinat'])
    expect(nameTokens('croci').has('croc') && nameTokens('croce').has('croc')).toBe(true)
    expect([...nameTokens('squat mtp')]).toEqual(['squat', 'multipower'])
    expect([...nameTokens('overhead ext. fascia')]).toEqual(['overhead', 'extension', 'elastic'])
  })

  // A real trainer's program (tester, 2026-12-01), each line as the import model rebuilt it from the PDF,
  // and what it is. The first import got 7 of these wrong and lost the variant of 6 more.
  const program: [string, string][] = [
    ["spinte man. p.30° 6-8 3 90'' con set di avvicinamento", 'Panca inclinata con manubri'],
    ["croci p.piana man. 3 12 60''", 'Croci con manubri'],
    ["alzate laterali p.45° 4 10/10 60''", 'Alzate laterali'],
    ["french press man. 3 12-10-8 90'' versione avanzata", 'French press'],
    ["overhead ext. fascia 3 10 60''", 'Estensioni sopra la testa con elastico'],
    ["affondi indietro 4 10/10 60''", 'Affondi indietro'],
    ["stacco rumeno man. 3 10 60''", 'Stacco rumeno con manubri'],
    ["lat pull down singolo 4 10/10 60''", 'Lat machine a un braccio'],
    ["rematore singolo 3 8/8 90''", 'Rematore con manubrio'],
    ["curl bil.ez 6-8 3 90''", 'Curl con bilanciere EZ'],
    ["bayesian curl 3 10/10 60''", 'Bayesian curl'],
    ["alzate laterali p.60° 3 8 90''", 'Alzate laterali'],
    ["face pull fascia 3 12 60''", 'Face pull'],
    ["calf in piedi singolo 3 12/12 60''", 'Calf raise'],
    ["spinte ai cavi 4 12-10-8-8 90''", 'Spinte ai cavi'],
    ["pectoral m. 3 10 60''", 'Pectoral machine'],
    ["curl concentrato man. 3 12-10-8 60''", 'Curl concentrato'],
    ["kickback cavo 8-10 3 60''", 'Kickback ai cavi'],
    ["pull-ups con elastico 4 max 90''", 'Trazioni assistite con elastico'],
    ["squat mtp 3 12-10-8 90''", 'Squat al multipower'],
    ["hip thrust 3 12-10-8 90''", 'Hip thrust'],
    ['v crunch 3x20', 'V-up'],
    ['russian twist 3x30', 'Russian twist'],
  ]
  test.each(program)('%s → %s', (line, name) => expect(found(line)).toBe(name))

  // The test program of the PDF import and other common ways to write them.
  const more: [string, string][] = [
    ['Panca piana bilanciere 4 8-6-6-4', 'Panca piana con bilanciere'],
    ['Spinte manubri panca 30° 3 10', 'Panca inclinata con manubri'],
    ['Lento avanti manubri seduto 3 8-10', 'Lento avanti con manubri'],
    ['Croci ai cavi alti 3 12', 'Croci ai cavi'],
    ['Push down corda', 'Pushdown ai cavi'],
    ['Trazioni presa prona 4 max', 'Trazioni'],
    ['Rematore manubrio 1 braccio 3 10/10', 'Rematore con manubrio'],
    ['Lat pulldown presa stretta 3 12', 'Lat machine'],
    ['Curl bilanciere EZ 3 12-10-8', 'Curl con bilanciere EZ'],
    ['Squat bilanciere 4 6-8', 'Squat con bilanciere'],
    ['Affondi bulgari 3 8/8 manubri', 'Squat bulgaro'],
    ['Leg curl seduto 3 12', 'Leg curl'],
    ['Calf in piedi alla macchina 4 15', 'Calf raise alla macchina'],
    ['Glute bridge 4x15', 'Ponte glutei'],
    ['Crunch inverso 3x12', 'Crunch inverso'],
    ['Wall sit 3x45"', 'Wall sit'],
    ['Step-up monopodalico 3x10', 'Step-up'],
    ['RDL 3x10', 'Stacco rumeno'],
    ['Pressa 45° 4x12', 'Leg press'],
    ['Front squat 4x5', 'Front squat'],
    ['Hack squat 4x10', 'Hack squat'],
    ['Stacco sumo 3x5', 'Stacco sumo'],
    ['Good morning 3x10', 'Good morning con bilanciere'],
    ['Hyperextension 3x15', 'Iperestensioni'],
    ['Panca declinata 3x10', 'Panca declinata con bilanciere'],
    ['Panca presa stretta 3x8', 'Panca presa stretta'],
    ['T-bar row 4x10', 'Rematore T-bar'],
    ['Pullover manubrio 3x12', 'Pullover con manubrio'],
    ['Pullover ai cavi 3x15', 'Pulldown a braccia tese'],
    ['Scrollate man. 3x15', 'Scrollate con manubri'],
    ['Arnold press 3x10', 'Arnold press'],
    ['Tirate al mento 3x12', 'Tirate al mento'],
    ['Alzate laterali ai cavi 3x15', 'Alzate laterali ai cavi'],
    ['Curl panca Scott 3x10', 'Curl alla panca Scott'],
    ['French press bil. EZ 3x10', 'French press con bilanciere EZ'],
    ['Skull crusher 3x10', 'French press con bilanciere EZ'],
    ['Pallof press 3x10', 'Pallof press'],
    ['Farmer walk 3x40m', 'Farmer walk'],
    ['Ab wheel 3x8', 'Ab wheel'],
    ['Leg raise 3x15', 'Sollevamento gambe a terra'],
    ['Leg raise alla sbarra 3x10', 'Sollevamento gambe alla sbarra'],
    ['Panca multipower 4x8', 'Panca piana al multipower'],
    ['Rematore alla macchina 3x12', 'Rematore alla macchina'],
  ]
  test.each(more)('%s → %s', (line, name) => expect(found(line)).toBe(name))

  test('no name or other name stands for two exercises', () => {
    const owner = new Map<string, string>()
    const clashes: string[] = []
    for (const e of catalog)
      for (const n of [e.name, ...e.aliases]) {
        const key = [...nameTokens(n)].sort().join(' ')
        const other = owner.get(key)
        if (other && other !== e.name) clashes.push(`${n}: ${other} / ${e.name}`)
        owner.set(key, e.name)
      }
    expect(clashes).toEqual([])
  })

  test('two exercises named as surely: no guess', () => {
    expect(found('kickback 3x12')).toBeNull()
    expect(found('Esercizio misterioso 3x10')).toBeNull()
  })

  test('a name the model invents is a catalog exercise only when it is another name of it', () => {
    const same = (name: string, line = name) => sameExercise(name, line, catalog)?.name ?? null
    expect(same('Glute bridge', 'Glute bridge 4x15')).toBe('Ponte glutei')
    expect(same('Croci alla panca inclinata 30° con manubri')).toBe('Croci su panca inclinata con manubri')
    expect(same('Curl concentrato con manubrio')).toBe('Curl concentrato')
    // More specific than anything in the catalog: stays new.
    expect(same('Curl concentrato su panca Scott', 'curl panca scott')).toBeNull()
    expect(same('Sissy squat')).toBeNull()
  })

  test('search finds other names too', () => {
    const lat = catalog.find((e) => e.name === 'Lat machine')!
    expect(searchExercise('pulldown', lat)).toBe(true)
    expect(searchExercise('lat', lat)).toBe(true)
    expect(searchExercise('panca', lat)).toBe(false)
    expect(searchExercise('', lat)).toBe(true)
  })
})
