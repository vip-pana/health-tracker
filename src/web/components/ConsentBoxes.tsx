import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { t } from '@/web/lib/i18n'

/*
  The two GDPR boxes for a new account (and for the consent screen): explicit consent to processing
  health data (art. 9.2.a) and the 18+ statement. Never pre-ticked; `onChange(true)` only when both are.
*/
export function ConsentBoxes({ onChange }: { onChange: (ok: boolean) => void }) {
  const [health, setHealth] = useState(false)
  const [adult, setAdult] = useState(false)
  useEffect(() => onChange(health && adult), [health, adult, onChange])
  return (
    <div className="space-y-3 text-sm text-neutral-700">
      <Box checked={health} onChange={setHealth}>
        {t.auth.consent.health[0]}
        <Link to="/privacy" target="_blank" className="font-semibold text-accent-700 underline">
          {t.auth.consent.health[1]}
        </Link>
        {t.auth.consent.health[2]}
      </Box>
      <Box checked={adult} onChange={setAdult}>
        {t.auth.consent.adult}
      </Box>
    </div>
  )
}

function Box({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-accent-600" />
      <span>{children}</span>
    </label>
  )
}
