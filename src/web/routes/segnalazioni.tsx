import { Link, createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { FEEDBACK_STATUSES, type FeedbackStatus } from '@/shared/feedback'
import { useAllFeedback, useSetFeedbackStatus } from '@/web/lib/feedback'
import { useMe } from '@/web/lib/auth'
import { intl, t } from '@/web/lib/i18n'
import { Loading, PillSelect, Segmented } from '@/web/components/ui'

export const Route = createFileRoute('/segnalazioni')({ component: Reports })

const f = t.shell.settings.feedback
const a = f.admin
const OPEN: FeedbackStatus[] = ['nuova', 'vista', 'in_lavorazione']
type Filter = 'open' | 'closed' | 'all'
const when = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Admins only (the server refuses everyone else): every report from every user, newest first, to triage.
function Reports() {
  const me = useMe()
  const all = useAllFeedback(!!me.data?.isAdmin)
  const setStatus = useSetFeedbackStatus()
  const [filter, setFilter] = useState<Filter>('open')
  const rows = (all.data ?? []).filter((r) => filter === 'all' || OPEN.includes(r.status) === (filter === 'open'))
  const open = (all.data ?? []).filter((r) => OPEN.includes(r.status)).length
  return (
    <section className="flex flex-col gap-3">
      <h1 className="truncate">{a.title}</h1>
      <Link to="/impostazioni" search={{ s: 'app' }} className="hit -mt-1 self-start text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
        {t.shell.settings.back}
      </Link>
      {!all.data ? (
        all.error ? (
          <p className="text-sm text-red-600">{all.error.message}</p>
        ) : (
          <Loading size="sm" />
        )
      ) : (
        <>
          <p className="text-sm text-neutral-500">{a.counts(open, all.data.length)}</p>
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'open', label: a.open },
              { value: 'closed', label: a.closed },
              { value: 'all', label: a.all },
            ]}
          />
          {!rows.length && <p className="py-4 text-sm text-neutral-500">{a.empty}</p>}
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="space-y-2 rounded-3xl bg-neutral-50 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${r.type === 'problema' ? 'bg-red-600/15 text-red-600' : 'bg-neutral-100 text-accent-700'}`}
                  >
                    {f.types[r.type]}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-neutral-500">{when.format(new Date(r.createdAt))}</span>
                  <PillSelect
                    size="sm"
                    label={a.status}
                    value={r.status}
                    onChange={(status) => setStatus.mutate({ id: r.id, status })}
                    options={FEEDBACK_STATUSES.map((s) => ({ value: s, label: a.statuses[s] }))}
                  />
                </div>
                <p className="text-[15px] whitespace-pre-line text-neutral-900">{r.text}</p>
                <p className="text-xs text-neutral-500">
                  {[r.email, r.source === 'chat' ? a.fromChat : a.fromSettings, r.page, r.device, r.version].filter(Boolean).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
