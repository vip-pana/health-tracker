import { intl, t } from '@/web/lib/i18n'
import { addDays } from '@/shared/nutrition'

const range = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const shortDate = (date: string) => range.format(new Date(`${date}T12:00:00Z`))

// "‹ 26 Oct – 1 Nov ›" for a week starting on `monday`.
export function WeekPicker({ monday, onChange }: { monday: string; onChange: (monday: string) => void }) {
  return (
    <div className="flex items-center justify-between">
      <button type="button" className="hit px-2 text-xl text-neutral-600" onClick={() => onChange(addDays(monday, -7))} aria-label={t.progress.prevWeek}>
        ‹
      </button>
      <p className="font-medium">
        {shortDate(monday)} – {shortDate(addDays(monday, 6))}
      </p>
      <button type="button" className="hit px-2 text-xl text-neutral-600" onClick={() => onChange(addDays(monday, 7))} aria-label={t.progress.nextWeek}>
        ›
      </button>
    </div>
  )
}
