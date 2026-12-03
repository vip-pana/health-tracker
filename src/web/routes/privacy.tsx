import { Link, createFileRoute } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { intl, t } from '@/web/lib/i18n'
import { sessionToken } from '@/web/lib/session'

export const Route = createFileRoute('/privacy')({ component: Privacy })

/*
  The privacy notice (GDPR art. 13), public: linked from sign-up, the consent screen and Impostazioni.
  Keep it true to what the code does; when it changes in substance, bump PRIVACY_VERSION
  (server/auth/privacy.ts) and the date below, so everyone is asked for consent again. The texts are in
  t.auth.privacy, Italian and English: the English one is a translation, change both together.
*/
const UPDATED = new Date(2026, 11, 2)

function Privacy() {
  const p = t.auth.privacy
  return (
    <div className="mx-auto max-w-xl space-y-6 bg-white px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] text-[15px] leading-relaxed text-neutral-700">
      <Link to={sessionToken() ? '/impostazioni' : '/accedi'} className="text-sm font-semibold text-accent-700">
        ← {t.common.back}
      </Link>
      <div className="space-y-2">
        <p className="font-display text-2xl font-extrabold text-accent-600 uppercase">NunMollapp</p>
        <h1>{p.title}</h1>
        <p className="text-sm text-neutral-500">{p.updated(UPDATED.toLocaleDateString(intl, { day: 'numeric', month: 'long', year: 'numeric' }))}</p>
      </div>

      <Section title={p.who.title}>
        <p>
          {p.who.before}
          <b>Vincenzo Ivan Panacciulli</b>
          {p.who.middle}
          <a href="mailto:privacy@nunmollapp.com" className="font-semibold text-accent-700 underline">
            privacy@nunmollapp.com
          </a>
          {p.who.after}
        </p>
      </Section>

      <Section title={p.data.title}>
        <Items items={p.data.items} />
        <p>{p.data.note}</p>
      </Section>

      <Section title={p.why.title}>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>{p.why.service.b}</b>
            {p.why.service.text}
            <b>{p.why.service.consent}</b>
            {p.why.service.after}
          </li>
          <li>
            <b>{p.why.security.b}</b>
            {p.why.security.text}
          </li>
        </ul>
        <p>{p.why.note}</p>
      </Section>

      <Section title={p.others.title}>
        <p>{p.others.intro}</p>
        <Items items={p.others.items} />
      </Section>

      <Section title={p.retention.title}>
        <p>{p.retention.text}</p>
      </Section>

      <Section title={p.rights.title}>
        <Items items={p.rights.items}>
          <li>
            <b>{p.rights.complaint.b}</b>
            {p.rights.complaint.text}
            <a href="https://www.garanteprivacy.it" target="_blank" rel="noreferrer" className="underline">
              garanteprivacy.it
            </a>
            {p.rights.complaint.after}
          </li>
        </Items>
      </Section>

      {[p.security, p.medical, p.age, p.changes].map((x) => (
        <Section key={x.title} title={x.title}>
          <p>{x.text}</p>
        </Section>
      ))}
    </div>
  )
}

// A bulleted list whose items start with a bold lead-in.
function Items({ items, children }: { items: { b: string; text: string }[]; children?: ReactNode }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((i) => (
        <li key={i.b}>
          <b>{i.b}</b>
          {i.text}
        </li>
      ))}
      {children}
    </ul>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold text-neutral-900">{title}</h2>
      {children}
    </section>
  )
}
