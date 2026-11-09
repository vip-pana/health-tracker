import { useState } from 'react'
import { t } from '@/web/lib/i18n'
import { equipmentLabel } from '@/web/lib/training'
import { EQUIPMENT, type EquipmentByPlace } from '@/web/lib/profile'
import { Button, Chips, Field, Input } from './ui'

const w = t.training.equipmentInput

// What is available at home and outdoors. A gym has everything, so it is not asked.
export function EquipmentByPlaceInput({ places, value, onChange }: { places: string[]; value: EquipmentByPlace; onChange: (v: EquipmentByPlace) => void }) {
  const asked = (['casa', 'aperto'] as const).filter((p) => places.includes(p))
  if (!asked.length) return null
  return (
    <div className="space-y-4">
      {asked.map((place) => (
        <PlaceEquipment key={place} place={place} value={value[place] ?? []} onChange={(list) => onChange({ ...value, [place]: list })} />
      ))}
    </div>
  )
}

function PlaceEquipment({ place, value, onChange }: { place: 'casa' | 'aperto'; value: string[]; onChange: (v: string[]) => void }) {
  const [adding, setAdding] = useState(false)
  const [extra, setExtra] = useState('')
  // Stable order (a tapped chip must not move); items added by hand go last, right before
  // "+ Altro", so they appear where they were just added.
  const all = [...EQUIPMENT, ...value.filter((v) => !EQUIPMENT.includes(v))]
  const options = all.map((e) => ({ value: e, label: equipmentLabel(e) }))
  const add = () => {
    const v = extra.trim().toLowerCase()
    if (v && !value.includes(v)) onChange([...value, v])
    setExtra('')
    setAdding(false)
  }
  return (
    <Field label={w.label(t.labels.places[place])} hint={w.hints[place]}>
      <div className="space-y-2">
        <Chips size="sm" options={options} value={value} onChange={onChange}>
          <button
            type="button"
            className="rounded-full border border-dashed border-neutral-300 px-2.5 py-1.5 text-xs font-medium text-neutral-500"
            onClick={() => setAdding(true)}
          >
            {w.other}
          </button>
        </Chips>
        {adding && (
          <div className="flex gap-2">
            <Input
              autoFocus
              placeholder={w.name}
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
            />
            <Button type="button" variant="secondary" onClick={add}>
              {w.ok}
            </Button>
          </div>
        )}
      </div>
    </Field>
  )
}
