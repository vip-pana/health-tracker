import { t } from '@/web/lib/i18n'

// How to make a dish, as the coach suggested it: always labeled as an indication, not a verified recipe.
export function Prep({ text }: { text: string | null | undefined }) {
  if (!text?.trim()) return null
  const steps = text
    .split(/\n+/)
    .map((s) => s.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim())
    .filter(Boolean)
  return (
    <span className="block space-y-1 rounded-xl bg-neutral-100 px-3 py-2">
      <span className="block text-[10px] font-bold tracking-wider text-neutral-500 uppercase">{t.nutrition.prep.title}</span>
      <span className="block space-y-0.5 text-sm text-neutral-700">
        {steps.map((s, i) => (
          <span key={i} className="flex gap-2">
            <span className="shrink-0 font-semibold text-neutral-500 tabular-nums">{i + 1}.</span>
            <span className="min-w-0">{s}</span>
          </span>
        ))}
      </span>
      <span className="block text-[11px] text-neutral-500">{t.nutrition.prep.disclaimer}</span>
    </span>
  )
}
