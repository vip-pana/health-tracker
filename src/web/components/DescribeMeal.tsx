import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import type { MealSlot } from '@/shared/nutrition'
import { estimateMeal, useAddEntries, type MealEstimate } from '@/web/lib/diary'
import { parseDecimal } from '@/web/lib/num'
import { Button, Input, TextArea } from './ui'
import { WAITS, Waiting } from './Waiting'

type Line = MealEstimate['items'][number] & { key: number }

// "Descrivi": write what you ate, the AI estimates it dish by dish, you fix or drop lines, then log.
export function DescribeMeal({ date, slot, onClose }: { date: string; slot: MealSlot; onClose: () => void }) {
  const [text, setText] = useState('')
  const [lines, setLines] = useState<Line[] | null>(null)
  const [note, setNote] = useState('')
  const add = useAddEntries(date)
  const estimate = useMutation({
    mutationFn: estimateMeal,
    onSuccess: (r) => {
      setLines(r.items.map((i, key) => ({ ...i, key })))
      setNote(r.note)
    },
  })
  const total = (lines ?? []).reduce((s, l) => s + l.kcal, 0)

  // A new kcal value scales the macros with it, so the line stays coherent.
  const setKcal = (key: number, v: string) =>
    setLines((ls) =>
      (ls ?? []).map((l) => {
        if (l.key !== key) return l
        const kcal = parseDecimal(v) ?? 0
        const k = l.kcal > 0 ? kcal / l.kcal : 0
        const r = (x: number) => Math.round(x * k * 10) / 10
        return { ...l, kcal, protein: r(l.protein), carbs: r(l.carbs), fat: r(l.fat) }
      }),
    )

  if (!lines)
    return (
      <div className="space-y-2">
        <TextArea
          rows={3}
          placeholder="es. antipasto di crudi, spaghetti alle vongole, frittura mista, due fette di pane, un calice di bianco"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <p className="text-xs text-neutral-500">L'AI stima porzioni da ristorante, olio compreso: poi controlli ogni piatto.</p>
        {estimate.isPending && <Waiting {...WAITS.stima} compact />}
        {estimate.error && <p className="text-sm text-red-600">{estimate.error.message}</p>}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>
            Annulla
          </Button>
          <Button className="flex-1" disabled={text.trim().length < 3 || estimate.isPending} onClick={() => estimate.mutate(text.trim())}>
            Stima
          </Button>
        </div>
      </div>
    )

  return (
    <div className="space-y-2">
      {lines.length === 0 ? (
        <p className="text-sm text-neutral-500">{note || 'Nessun piatto riconosciuto: riscrivi la descrizione.'}</p>
      ) : (
        <ul className="divide-y divide-neutral-200 rounded-2xl bg-neutral-50 px-3">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug font-medium">{l.label}</p>
                <p className="text-xs text-neutral-500">
                  {l.portion && `${l.portion} · `}P {l.protein} · C {l.carbs} · G {l.fat}
                </p>
              </div>
              <Input
                inputMode="numeric"
                aria-label={`kcal di ${l.label}`}
                className="w-[4.5rem]! px-2.5! py-1.5! text-right"
                value={String(l.kcal)}
                onChange={(e) => setKcal(l.key, e.target.value)}
              />
              <span className="text-xs text-neutral-500">kcal</span>
              <button
                type="button"
                aria-label={`Togli ${l.label}`}
                className="px-1 text-sm text-red-600"
                onClick={() => setLines((ls) => (ls ?? []).filter((x) => x.key !== l.key))}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {note && lines.length > 0 && <p className="text-xs text-neutral-500">{note}</p>}
      <p className="text-xs text-neutral-500">È una stima dell'AI: al ristorante può sbagliare del 20–30%.</p>
      {add.error && <p className="text-sm text-red-600">{add.error.message}</p>}
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => setLines(null)}>
          Riscrivi
        </Button>
        <Button
          className="flex-1"
          disabled={!lines.length || add.isPending}
          onClick={() =>
            add.mutate(
              {
                mealSlot: slot,
                items: lines.map((l) => ({
                  kind: 'quick' as const,
                  label: l.label,
                  kcal: l.kcal,
                  protein: l.protein,
                  carbs: l.carbs,
                  fat: l.fat,
                  estimated: true,
                })),
              },
              { onSuccess: onClose },
            )
          }
        >
          Aggiungi · {Math.round(total)} kcal
        </Button>
      </div>
    </div>
  )
}
