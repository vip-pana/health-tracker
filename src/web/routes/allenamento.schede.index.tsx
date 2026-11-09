import { Link, createFileRoute } from '@tanstack/react-router'
import { programsQuery, useActivateProgram, usePrograms } from '@/web/lib/training'
import { Skeleton, SkeletonGroup } from '@/web/components/ui'
import { prefetch } from '@/web/lib/query'

export const Route = createFileRoute('/allenamento/schede/')({ loader: () => prefetch(programsQuery()), component: Programs })

function Programs() {
  const { data, isLoading } = usePrograms()
  const activate = useActivateProgram()

  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between">
        <h1>Schede</h1>
        <Link
          to="/allenamento/schede/$id"
          params={{ id: 'nuova' }}
          className="rounded-full bg-accent-600 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase"
        >
          + Nuova
        </Link>
      </header>
      {isLoading ? (
        <SkeletonGroup className="divide-y divide-neutral-200">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center justify-between gap-2 py-3">
              <div className="space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-8 w-20" />
            </div>
          ))}
        </SkeletonGroup>
      ) : !data?.length ? (
        <p className="text-sm text-neutral-500">Nessuna scheda. Creala a mano o fattela proporre dal Coach.</p>
      ) : (
        <ul className="divide-y divide-neutral-200">
          {data.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-3">
              <Link to="/allenamento/schede/$id" params={{ id: String(p.id) }} className="min-w-0">
                <p className="truncate font-medium">{p.name}</p>
                <p className="text-xs text-neutral-500">
                  {[p.goal, p.weeks && `${p.weeks} settimane`, p.source === 'ai' && 'dal Coach'].filter(Boolean).join(' · ') || 'Scheda'}
                </p>
              </Link>
              {p.isActive ? (
                <span className="shrink-0 text-sm font-medium text-accent-700">Attiva</span>
              ) : (
                <button type="button" className="shrink-0 text-sm text-accent-700" disabled={activate.isPending} onClick={() => activate.mutate(p.id)}>
                  Attiva
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
