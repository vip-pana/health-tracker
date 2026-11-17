import { useState } from 'react'

/*
  The 6-digit email code as six boxes. One real input lies over them (transparent, caret hidden), so
  iOS "From Mail" autofill (one-time-code), paste and backspace work as in any field; the boxes only
  show its digits and where the next one goes.
*/
export function CodeInput({ value, onChange, label, invalid }: { value: string; onChange: (v: string) => void; label: string; invalid?: boolean }) {
  const [focused, setFocused] = useState(false)
  const next = Math.min(value.length, 5)
  return (
    <div className="relative">
      <div className="grid grid-cols-6 gap-2" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <div
            key={i}
            className={`flex aspect-[4/5] items-center justify-center rounded-xl border bg-neutral-50 font-display text-4xl text-neutral-900 transition-colors ${
              invalid ? 'border-red-600' : focused && i === next ? 'border-accent-600' : value[i] ? 'border-neutral-400' : 'border-neutral-200'
            }`}
          >
            {value[i] ?? ''}
          </div>
        ))}
      </div>
      <input
        aria-label={label}
        aria-invalid={invalid}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        // Larger than 16px, or iOS zooms the page on focus; the text itself is invisible.
        className="absolute inset-0 h-full w-full bg-transparent text-base text-transparent caret-transparent outline-none selection:bg-transparent"
        autoFocus
        required
      />
    </div>
  )
}
