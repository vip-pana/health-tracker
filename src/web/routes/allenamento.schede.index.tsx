import { Link, createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { AskProgramSheet } from '@/web/components/AskProgram'
import { IconSparkle } from '@/web/components/icons'
import { programsQuery, useActivateProgram, usePrograms, weekdayName } from '@/web/lib/training'
import { Skeleton, SkeletonGroup } from '@/web/components/ui'
import { prefetch } from '@/web/lib/query'
import { t } from '@/web/lib/i18n'

const w = t.training.programs

export const Route = createFileRoute('/allenamento/schede/')({ loader: () => prefetch(programsQuery()), component: Programs })

type Program = NonNullable<ReturnType<typeof usePrograms>['data']>[number]

// What a program is, in one line: days, weeks, who made it.
const facts = (p: Program) => [p.days.length > 0 && w.days(p.days.length), p.weeks && w.weeks(p.weeks), p.source === 'ai' && w.fromCoach].filter(Boolean)

/*
  Same look as Oggi and Statistiche: the active program is a big card with its days (as the day card
  on Oggi: a row each, with how many exercises), the others a card of rows with "Attiva" to switch.
*/
function Programs() {
  const { data, isLoading } = usePrograms()
  const active = data?.find((p) => p.isActive)
  const others = data?.filter((p) => !p.isActive) ?? []
  const [asking, setAsking] = useState(false)

  return (
    <section className="space-y-3">
      <header className="flex items-center justify-between">
        <h1>{w.title}</h1>
        {/* Programs come only from the coach: no program by hand. */}
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="hit flex items-center gap-1.5 rounded-full bg-accent-600 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase"
        >
          <IconSparkle className="size-4" />
          {w.new}
        </button>
      </header>
      {isLoading ? (
        <SkeletonGroup className="space-y-3">
          <Skeleton className="h-64 w-full rounded-3xl" />
          <Skeleton className="h-36 w-full rounded-3xl" />
        </SkeletonGroup>
      ) : !data?.length ? (
        <p className="rounded-3xl bg-neutral-50 p-5 text-sm text-neutral-600">{w.empty}</p>
      ) : (
        <>
          {active && <ActiveCard program={active} />}
          {others.length > 0 && <OthersCard programs={others} title={active ? w.others : w.all} />}
        </>
      )}
      {asking && <AskProgramSheet onClose={() => setAsking(false)} />}
    </section>
  )
}

function ActiveCard({ program: p }: { program: Program }) {
  return (
    <Link
      to="/allenamento/schede/$id"
      params={{ id: String(p.id) }}
      className="block space-y-3 rounded-3xl bg-neutral-50 p-5 ring-1 ring-accent-200 transition active:opacity-80"
    >
      <div>
        <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{[w.active, ...facts(p)].join(' · ')}</p>
        <p className="font-display text-3xl leading-none font-extrabold uppercase">{p.name}</p>
        {p.goal && <p className="mt-1 text-xs text-neutral-500 first-letter:uppercase">{p.goal}</p>}
      </div>
      {p.days.length > 0 && (
        <ul className="divide-y divide-neutral-200">
          {p.days.map((d, i) => (
            <li key={d.id} className="flex items-center gap-3 py-2 first:pt-0">
              <span className="w-10 shrink-0 rounded-full bg-accent-100 py-1 text-center text-[11px] font-bold text-accent-700 uppercase">
                {d.weekday ? weekdayName(d.weekday, 'short') : t.training.home.dayChip(i + 1)}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900">{d.name}</span>
              <span className="flex shrink-0 items-baseline gap-1.5">
                <span className="font-display text-2xl leading-none font-extrabold text-neutral-900 tabular-nums">{d.exercises}</span>
                <span className="text-[11px] font-medium text-neutral-500">{t.training.home.exerciseWord(d.exercises)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs font-semibold text-neutral-700">{w.open} ›</p>
    </Link>
  )
}

function OthersCard({ programs, title }: { programs: Program[]; title: string }) {
  const activate = useActivateProgram()
  return (
    <div className="rounded-3xl bg-neutral-50 px-4 py-3">
      <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{title}</p>
      <ul className="divide-y divide-neutral-200">
        {programs.map((p) => (
          <li key={p.id} className="flex items-center gap-3">
            {/* The whole row opens the program, not only its text. */}
            <Link to="/allenamento/schede/$id" params={{ id: String(p.id) }} className="min-w-0 flex-1 py-2.5 transition active:opacity-60">
              <span className="block truncate text-sm font-semibold text-neutral-900">{p.name}</span>
              <span className="block truncate text-xs text-neutral-500">{facts(p).join(' · ') || w.program}</span>
            </Link>
            <button
              type="button"
              className="hit shrink-0 rounded-full bg-neutral-100 px-3 py-2 text-[11px] font-bold tracking-wide uppercase"
              disabled={activate.isPending}
              onClick={() => activate.mutate(p.id)}
            >
              {w.activate}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
