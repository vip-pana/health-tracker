import { CodeInput } from '@/web/components/CodeInput'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ask } from '@/web/components/Confirm'
import {
  exportMyData,
  logout,
  useChangeEmail,
  useCreateInvite,
  useDeleteAccount,
  useEndSession,
  useGoogleLink,
  useInvites,
  useLogoutOthers,
  useMe,
  useSendDeleteCode,
  useSendEmailChangeCode,
  useSessions,
} from '@/web/lib/auth'
import { looksLikeEmail } from '@/web/components/AuthForm'
import { GoogleButton } from '@/web/components/GoogleButton'
import { Sheet } from '@/web/components/Sheet'
import { webAppUrl } from '@/web/lib/api'
import { saveFile, shareText } from '@/web/lib/share'
import { useState, type ReactNode } from 'react'
import { Button, Field, Input, PillSelect, Skeleton, SkeletonGroup } from '@/web/components/ui'
import { IconBell, IconDumbbell, IconSettings, IconTheme } from '@/web/components/icons'
import { hapticsOn, setHaptics } from '@/web/lib/haptics'
import { isMuted, setMuted } from '@/web/lib/sound'
import { holdOverrun, setHoldOverrun } from '@/web/lib/workout-prefs'
import {
  disablePush,
  enablePush,
  pushEnabled,
  pushSupported,
  subscribeDevice,
  testPush,
  useReminders,
  useSaveReminders,
  type ReminderConfig,
} from '@/web/lib/push'
import { allowReminders } from '@/web/lib/reminders'
import { isNative } from '@/web/lib/native'
import { isInstalled } from '@/web/lib/install'
import { InstallSheet } from '@/web/components/InstallApp'
import { FeedbackSheet } from '@/web/components/Feedback'
import { useAllFeedback } from '@/web/lib/feedback'
import { REMINDER_KINDS, TIME, type ReminderKind } from '@/shared/reminders'
import { setThemeMode, themeMode, type ThemeMode } from '@/web/lib/theme'
import { intl, languageMode, setLanguageMode, t, type LanguageMode } from '@/web/lib/i18n'

const SECTIONS = ['aspetto', 'allenamento', 'promemoria', 'account', 'app'] as const
type Section = (typeof SECTIONS)[number]

export const Route = createFileRoute('/impostazioni')({
  // ?s=aspetto: one group of settings on its own page (the phone's back gesture returns to the list).
  validateSearch: (q: Record<string, unknown>): { s?: Section } => (SECTIONS.includes(q.s as Section) ? { s: q.s as Section } : {}),
  component: Settings,
})

const s = t.shell.settings
const c = s.cards

/*
  Like a phone's settings, in the look of Schede and Piani: the account as a card on top, then one row
  per group (Aspetto, Allenamento, Promemoria, Altro) with what is set now; a tap opens that group on its
  own page, made of cards with a small title each. Reached from "Opzioni".
*/
function Settings() {
  const { s: section } = Route.useSearch()
  if (!section) return <SettingsList />
  const titles: Record<Section, string> = { aspetto: s.appearance, allenamento: s.training, promemoria: t.reminders.title, account: s.account, app: s.other }
  return (
    <section className="flex flex-col gap-3">
      <h1 className="truncate">{titles[section]}</h1>
      {/* Back as on a program's page: a small link under the title (the phone's back gesture works too). */}
      <Link to="/impostazioni" className="hit -mt-1 self-start text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
        {s.back}
      </Link>
      {section === 'aspetto' && <AppearanceGroup />}
      {section === 'allenamento' && <TrainingGroup />}
      {section === 'promemoria' && <RemindersGroup />}
      {section === 'account' && <AccountGroup />}
      {section === 'app' && <AppGroup />}
    </section>
  )
}

// The groups, each with what is set now (theme and language, reminders on).
function SettingsList() {
  const reminders = useReminders()
  const on = reminders.data ? REMINDER_KINDS.filter((k) => reminders.data.config[k].on).length : null
  const rows: { section: Section; title: string; detail: string; Icon: (p: { className?: string }) => ReactNode }[] = [
    { section: 'aspetto', title: s.appearance, detail: `${s.themes[themeMode()]} · ${t.settings.languages[languageMode()]}`, Icon: IconTheme },
    { section: 'allenamento', title: s.training, detail: s.trainingDetail, Icon: IconDumbbell },
    { section: 'promemoria', title: t.reminders.title, detail: on === null ? '…' : s.remindersOn(on), Icon: IconBell },
    { section: 'app', title: s.other, detail: s.otherDetail, Icon: IconSettings },
  ]
  return (
    <section className="space-y-3">
      <h1>{s.title}</h1>
      <AccountCard />
      <ul className="space-y-2">
        {rows.map(({ section, title, detail, Icon }) => (
          <li key={section}>
            <Link
              to="/impostazioni"
              search={{ s: section }}
              className="flex items-center gap-3 rounded-2xl bg-neutral-50 px-3.5 py-3 transition-transform duration-100 active:scale-[0.98]"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-neutral-100 text-neutral-700">
                <Icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-xl leading-none font-extrabold uppercase">{title}</span>
                <span className="mt-1 block truncate text-xs text-neutral-500">{detail}</span>
              </span>
              <Chevron />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

// Who is signed in, as the big card on Schede and Piani: a tap opens the account's page.
function AccountCard() {
  const { data: me } = useMe()
  return (
    <Link to="/impostazioni" search={{ s: 'account' }} className="block space-y-3 rounded-3xl bg-neutral-50 p-5 transition active:opacity-80">
      <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{s.account}</p>
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-accent-100 font-display text-2xl font-extrabold text-accent-700 uppercase">
          {me?.email.charAt(0)}
        </span>
        {me ? (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-semibold text-neutral-900">{me.email}</span>
            <span className="block text-xs text-neutral-500">{me.google ? s.google.linked : s.emailOnly}</span>
          </span>
        ) : (
          <SkeletonGroup className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-44 max-w-full" />
            <Skeleton className="h-3 w-32" />
          </SkeletonGroup>
        )}
      </div>
      <p className="text-xs font-semibold text-neutral-700">{s.manage} ›</p>
    </Link>
  )
}

function AppearanceGroup() {
  const [theme, setTheme] = useState<ThemeMode>(themeMode)
  const [language, setLanguage] = useState<LanguageMode>(languageMode)
  return (
    <Card>
      <li className="flex items-center gap-3 py-2.5">
        <Text label={s.theme} />
        <PillSelect
          label={s.theme}
          value={theme}
          options={(['dark', 'light', 'auto'] as const).map((value) => ({ value, label: s.themes[value] }))}
          onChange={(v) => {
            setTheme(v)
            setThemeMode(v)
          }}
        />
      </li>
      <li className="flex items-center gap-3 py-2.5">
        <Text label={t.settings.language} />
        <PillSelect
          label={t.settings.language}
          value={language}
          options={(['it', 'en', 'auto'] as const).map((value) => ({ value, label: t.settings.languages[value] }))}
          onChange={(v) => {
            setLanguage(v)
            setLanguageMode(v)
          }}
        />
      </li>
    </Card>
  )
}

function TrainingGroup() {
  const [sound, setSound] = useState(() => !isMuted())
  const [haptics, setHapticsState] = useState(hapticsOn)
  const [overrun, setOverrunState] = useState(holdOverrun)
  const [push, setPushState] = useState(pushEnabled)
  const [pushNote, setPushNote] = useState('')
  return (
    <>
      <Card title={c.timers}>
        <Toggle
          label={s.sound.label}
          hint={s.sound.hint}
          on={sound}
          onChange={(v) => {
            setSound(v)
            setMuted(!v)
          }}
        />
        <Toggle
          label={s.haptics.label}
          hint={s.haptics.hint}
          on={haptics}
          onChange={(v) => {
            setHapticsState(v)
            setHaptics(v)
          }}
        />
        <Toggle
          label={s.overrun.label}
          hint={overrun ? s.overrun.on : s.overrun.off}
          on={overrun}
          onChange={(v) => {
            setOverrunState(v)
            setHoldOverrun(v)
          }}
        />
      </Card>
      <Card title={c.notifications}>
        <Toggle
          label={s.restPush.label}
          hint={pushNote || (pushSupported() ? s.restPush.hint : s.restPush.homeOnly)}
          on={push}
          onChange={(v) => {
            if (!v) {
              disablePush()
              setPushState(false)
              return
            }
            setPushNote('…')
            enablePush()
              .then(async (r) => {
                setPushState(r === 'ok')
                if (r === 'ok') await testPush()
                setPushNote(r === 'ok' ? s.restPush.on : r === 'denied' ? s.restPush.denied : s.restPush.addToHome)
              })
              .catch(() => setPushNote(s.restPush.failed))
          }}
        />
      </Card>
    </>
  )
}

// Profile shortcuts and app upkeep (install, force update, version).
function AppGroup() {
  const [updating, setUpdating] = useState(false)
  const [reporting, setReporting] = useState(false)
  const { data: me } = useMe()
  return (
    <>
      <Card title={s.feedback.card}>
        <ButtonRow label={s.feedback.row} hint={s.feedback.rowHint} onClick={() => setReporting(true)} />
        {me?.isAdmin && <ReportsRow />}
      </Card>
      {reporting && <FeedbackSheet onClose={() => setReporting(false)} />}
      <Card title={c.profile}>
        <LinkRow to="/profilo/modifica" label={s.editProfile} />
        <LinkRow to="/benvenuto" label={s.redoSetup} />
      </Card>
      <Card title={c.app}>
        {!isInstalled() && <InstallRow />}
        {/* Also in the iOS app: it loads its pages from the server, so reloading picks up a new release. */}
        <ButtonRow
          label={updating ? s.updating : s.update}
          hint={s.version(new Date(__BUILD_TIME__).toLocaleString(intl, { dateStyle: 'short', timeStyle: 'short' }))}
          disabled={updating}
          onClick={() => {
            setUpdating(true)
            void forceUpdate()
          }}
          trailing={
            // Spins while the cache is dropped and the new version loads.
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              className={updating ? 'size-5 shrink-0 animate-spin text-accent-600' : 'size-5 shrink-0 text-neutral-400'}
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <path d="M21 3v6h-6" />
            </svg>
          }
        />
      </Card>
    </>
  )
}

// Admins: the reports page, with how many wait.
function ReportsRow() {
  const all = useAllFeedback()
  const open = all.data?.filter((r) => r.status === 'nuova').length ?? 0
  return (
    <li>
      <Link to="/segnalazioni" className={rowClass}>
        <Text label={s.feedback.admin.row} hint={all.data ? s.feedback.admin.rowHint(open) : '…'} />
        <Chevron />
      </Link>
    </li>
  )
}

// Drop the cached app (service worker and its caches) and reload from the server.
async function forceUpdate() {
  // Let the spinner show for a moment: the reload is otherwise too quick to notice.
  const shown = new Promise((r) => setTimeout(r, 900))
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? []
    await Promise.all(regs.map((r) => r.unregister()))
    // No Cache Storage in the iOS app's webview: read it from globalThis, so a missing one is just skipped.
    const store = globalThis.caches as CacheStorage | undefined
    const keys = (await store?.keys()) ?? []
    await Promise.all(keys.map((k) => store!.delete(k)))
  } finally {
    await shown
    location.reload()
  }
}

/*
  "Dispositivi": where the account is signed in (this device first), each with when it was last used;
  any other one signs out with a tap (a lost phone, a shared computer), or all of them at once. Every new
  sign-in also sends an email, which points here.
*/
function DevicesRow() {
  const [open, setOpen] = useState(false)
  const sessions = useSessions()
  const d = s.devices
  return (
    <>
      <ButtonRow label={d.label} hint={sessions.data ? d.hint(sessions.data.length) : '…'} onClick={() => setOpen(true)} />
      {open && <DevicesSheet onClose={() => setOpen(false)} />}
    </>
  )
}

// "Usato oggi / ieri / il 3 dic": lastUsedAt moves at most once a day, so the day is all it can tell.
function usedWhen(iso: string) {
  const day = new Date(iso).toDateString()
  if (day === new Date().toDateString()) return s.devices.usedToday
  if (day === new Date(Date.now() - 86_400_000).toDateString()) return s.devices.usedYesterday
  return s.devices.usedOn(shortDay(iso))
}

const shortDay = (iso: string) => new Date(iso).toLocaleDateString(intl, { day: 'numeric', month: 'short' })

function DevicesSheet({ onClose }: { onClose: () => void }) {
  const sessions = useSessions()
  const end = useEndSession()
  const others = useLogoutOthers()
  const d = s.devices
  const list = sessions.data ?? []
  const error = (end.error ?? others.error ?? sessions.error)?.message
  return (
    <Sheet title={d.title} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-neutral-700">{d.body}</p>
        {sessions.isPending ? (
          <SkeletonGroup className="space-y-2 rounded-3xl bg-neutral-50 px-4 py-3">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </SkeletonGroup>
        ) : (
          <ul className="divide-y divide-neutral-200 rounded-3xl bg-neutral-50 px-4">
            {list.map((session) => (
              <li key={session.id} className="flex items-center gap-3 py-2.5">
                <Text
                  label={session.device ?? d.unknown}
                  hint={`${session.current ? d.thisDevice : usedWhen(session.lastUsedAt)} · ${d.since(shortDay(session.createdAt))}`}
                />
                {!session.current && (
                  <button
                    type="button"
                    disabled={end.isPending}
                    onClick={() => end.mutate(session.id)}
                    className="hit shrink-0 rounded-full bg-neutral-100 px-3 py-2 text-[11px] font-bold tracking-wide text-red-600 uppercase transition active:scale-95"
                  >
                    {d.signOut}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        {list.filter((x) => !x.current).length > 1 && (
          <Button
            type="button"
            variant="secondary"
            disabled={others.isPending}
            onClick={() => ask(d.ask, { message: d.askMessage, confirmLabel: d.logoutOthers, danger: false }).then((ok) => ok && others.mutate())}
            className="w-full"
          >
            {d.logoutOthers}
          </Button>
        )}
      </div>
    </Sheet>
  )
}

/*
  "Cambia email": the new address, then the code sent there (proof that it is yours). The old address
  gets a notice; every other device is signed out, this one stays in.
*/
function EmailRow({ email }: { email: string }) {
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(false)
  return (
    <>
      <ButtonRow
        label={email}
        hint={done ? s.changeEmail.changed : s.changeEmail.hint}
        onClick={() => {
          setDone(false)
          setOpen(true)
        }}
      />
      {open && (
        <ChangeEmailSheet
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false)
            setDone(true)
          }}
        />
      )}
    </>
  )
}

function ChangeEmailSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [badEmail, setBadEmail] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [resent, setResent] = useState(false)
  const send = useSendEmailChangeCode()
  const change = useChangeEmail()
  const e = s.changeEmail
  return (
    <Sheet title={e.title} onClose={onClose}>
      {!sentTo ? (
        <form
          noValidate
          className="space-y-4"
          onSubmit={(ev) => {
            ev.preventDefault()
            const address = email.trim()
            if (!looksLikeEmail(address)) return setBadEmail(true)
            send.mutate(address, { onSuccess: () => setSentTo(address) })
          }}
        >
          <p className="text-sm text-neutral-700">{e.body}</p>
          <Field label={e.newEmail}>
            <Input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              value={email}
              onChange={(ev) => {
                setEmail(ev.target.value)
                setBadEmail(false)
              }}
              aria-invalid={badEmail}
            />
          </Field>
          {badEmail && <p className="-mt-2 text-sm text-red-600">{email.trim() ? t.auth.form.badEmail : t.auth.form.noEmail}</p>}
          {send.error && <p className="text-sm text-red-600">{send.error.message}</p>}
          <Button type="submit" disabled={send.isPending} className="w-full">
            {send.isPending ? '…' : e.sendCode}
          </Button>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(ev) => {
            ev.preventDefault()
            if (code.length === 6) change.mutate({ email: sentTo, code }, { onSuccess: onDone })
          }}
        >
          <p className="text-sm text-neutral-700">{e.codeSent(sentTo)}</p>
          <CodeInput value={code} onChange={setCode} label={e.code} invalid={!!change.error} />
          {change.error && <p className="text-sm text-red-600">{change.error.message}</p>}
          <Button type="submit" disabled={change.isPending || code.length < 6} className="w-full">
            {change.isPending ? '…' : e.confirm}
          </Button>
          <div className="flex justify-between text-sm font-semibold text-accent-700">
            <button
              type="button"
              onClick={() => {
                setCode('')
                setResent(false)
                change.reset()
                setSentTo(null)
              }}
            >
              {t.auth.form.changeEmail}
            </button>
            <button
              type="button"
              disabled={send.isPending}
              onClick={() => {
                setResent(true)
                send.mutate(sentTo)
              }}
            >
              {resent && !send.isPending ? t.auth.form.resent : t.auth.form.resend}
            </button>
          </div>
          {send.error && <p className="text-sm text-red-600">{send.error.message}</p>}
        </form>
      )}
    </Sheet>
  )
}

// Google linked to this account: sign in with one tap (the email code always works too).
function GoogleRow({ google }: { google: string | null }) {
  const { link, unlink } = useGoogleLink()
  const error = (link.error ?? unlink.error)?.message
  if (!google)
    return (
      <li className="py-2.5">
        <GoogleButton purpose={{ kind: 'link' }} label={s.google.link} onToken={(token) => link.mutate(token)} />
        {error && <p className="pt-1 text-xs text-red-600">{error}</p>}
      </li>
    )
  return (
    <ButtonRow
      label={s.google.linked}
      hint={error ?? google}
      disabled={unlink.isPending}
      onClick={() => ask(s.google.ask, { message: s.google.askMessage, confirmLabel: s.google.unlink }).then((ok) => ok && unlink.mutate())}
      trailing={<Pill>{s.google.unlink}</Pill>}
    />
  )
}

// GDPR access and portability: everything the app holds about you, as a file.
function ExportRow() {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const run = () => {
    setState('busy')
    exportMyData()
      .then((json) => saveFile(s.export.file(new Date().toISOString().slice(0, 10)), json))
      .then(() => setState('idle'))
      .catch(() => setState('error'))
  }
  return (
    <ButtonRow
      label={s.export.label}
      hint={state === 'busy' ? s.export.busy : state === 'error' ? s.export.failed : s.export.hint}
      disabled={state === 'busy'}
      onClick={run}
    />
  )
}

// GDPR erasure (and withdrawing consent): the account and all its data, after a code sent by email. Not for the owner.
function DeleteAccount({ owner }: { owner: boolean }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const sendCode = useSendDeleteCode()
  const del = useDeleteAccount()
  const d = s.deleteAccount
  if (owner) return <p className="px-4 text-center text-[11px] text-neutral-500">{d.owner}</p>
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="hit mx-auto block py-1 text-xs font-semibold text-red-600">
        {d.row}
      </button>
      {open && (
        <Sheet title={d.title} onClose={() => setOpen(false)}>
          <div className="space-y-4">
            <p className="text-sm text-neutral-700">{d.body}</p>
            {!sendCode.isSuccess ? (
              <>
                {sendCode.error && <p className="text-sm text-red-600">{sendCode.error.message}</p>}
                <Button type="button" variant="danger" disabled={sendCode.isPending} onClick={() => sendCode.mutate()} className="w-full">
                  {sendCode.isPending ? '…' : d.sendCode}
                </Button>
              </>
            ) : (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  del.mutate(code, {
                    onSuccess: () => {
                      qc.clear()
                      navigate({ to: '/accedi' })
                    },
                  })
                }}
              >
                <CodeInput value={code} onChange={setCode} label={d.code} invalid={!!del.error} />
                {del.error && <p className="text-sm text-red-600">{del.error.message}</p>}
                <Button type="submit" variant="danger" disabled={del.isPending || code.length < 6} className="w-full">
                  {del.isPending ? '…' : d.confirm}
                </Button>
              </form>
            )}
          </div>
        </Sheet>
      )}
    </>
  )
}

// Owner only: a one-time sign-up link, shared (or copied), with how many joined and how many are still open.
function InviteRow() {
  const invites = useInvites(true)
  const create = useCreateInvite()
  const [note, setNote] = useState('')
  const open = invites.data?.filter((i) => !i.usedBy && new Date(i.expiresAt) > new Date()).length ?? 0
  const joined = invites.data?.filter((i) => i.usedBy).length ?? 0
  const invite = () =>
    create.mutate(undefined, {
      onSuccess: async ({ code }) => {
        const link = `${webAppUrl()}/invito/${code}`
        const r = await shareText(s.invite.shareTitle, s.invite.shareText(link))
        setNote(r === 'copied' ? s.invite.copied : s.invite.shared)
      },
      onError: (e) => setNote(e.message),
    })
  return (
    <ButtonRow
      label={create.isPending ? s.invite.creating : s.invite.label}
      hint={note || (joined || open ? s.invite.counts(joined, open) : s.invite.hint)}
      disabled={create.isPending}
      onClick={invite}
      trailing={<Pill>{s.invite.action}</Pill>}
    />
  )
}

// Sign-in (email, Google, other devices), invites (owner only), your data, then sign-out and deletion.
function AccountGroup() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: me } = useMe()
  return (
    <>
      <Card title={c.signIn}>
        {me ? (
          <EmailRow email={me.email} />
        ) : (
          <li className="py-2.5">
            <Text label="…" />
          </li>
        )}
        {me && <GoogleRow google={me.google} />}
        <DevicesRow />
      </Card>
      {me?.isAdmin && (
        <Card title={c.invites}>
          <InviteRow />
        </Card>
      )}
      <Card title={c.data}>
        <ExportRow />
        <li>
          <Link to="/privacy" className={rowClass}>
            <Text label={s.privacy} />
            <Chevron />
          </Link>
        </li>
      </Card>
      <button
        type="button"
        onClick={() =>
          ask(s.logout.ask, { confirmLabel: s.logout.label, danger: false }).then(async (ok) => {
            if (!ok) return
            await logout()
            qc.clear()
            navigate({ to: '/accedi' })
          })
        }
        className="hit w-full rounded-full bg-neutral-100 py-3 text-xs font-bold tracking-wide text-red-600 uppercase transition active:scale-[0.98]"
      >
        {s.logout.label}
      </button>
      {me && <DeleteAccount owner={me.isAdmin} />}
    </>
  )
}

// One card of a group's page: a small title, then rows split by lines (as "Altre schede").
function Card({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  return (
    <div className="rounded-3xl bg-neutral-50 px-4 py-3">
      {title && <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{title}</p>}
      {note && <p className="pt-1 text-xs text-neutral-500">{note}</p>}
      <ul className="divide-y divide-neutral-200">{children}</ul>
    </div>
  )
}

const rowClass = 'flex w-full items-center gap-3 py-2.5 text-left transition active:opacity-60 disabled:opacity-100'

function Text({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold text-neutral-900">{label}</span>
      {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
    </span>
  )
}

function ButtonRow({
  label,
  hint,
  disabled,
  onClick,
  trailing = <Chevron />,
}: {
  label: string
  hint?: string
  disabled?: boolean
  onClick: () => void
  trailing?: ReactNode
}) {
  return (
    <li>
      <button type="button" disabled={disabled} onClick={onClick} className={rowClass}>
        <Text label={label} hint={hint} />
        {trailing}
      </button>
    </li>
  )
}

function LinkRow({ to, label }: { to: '/profilo/modifica' | '/benvenuto'; label: string }) {
  return (
    <li>
      <Link to={to} className={rowClass}>
        <Text label={label} />
        <Chevron />
      </Link>
    </li>
  )
}

// A small grey pill on the right of a row ("Invita", "Scollega"), like "Attiva" on Schede.
function Pill({ children }: { children: ReactNode }) {
  return <span className="shrink-0 rounded-full bg-neutral-100 px-3 py-2 text-[11px] font-bold tracking-wide text-neutral-900 uppercase">{children}</span>
}

function Chevron() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="size-5 shrink-0 text-neutral-400"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <li>
      <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={rowClass}>
        <Text label={label} hint={hint} />
        <Switch on={on} />
      </button>
    </li>
  )
}

function Switch({ on }: { on: boolean }) {
  return (
    <span
      className={
        on ? 'flex h-7 w-12 shrink-0 items-center rounded-full bg-accent-600 p-1' : 'flex h-7 w-12 shrink-0 items-center rounded-full bg-neutral-200 p-1'
      }
    >
      <span className={on ? 'size-5 translate-x-5 rounded-full bg-black transition' : 'size-5 rounded-full bg-neutral-500 transition'} />
    </span>
  )
}

/*
  Daily reminders (server/reminders.ts): sent by the server as Web Push at the chosen time, only when the
  thing is still to do. Switching one on subscribes this device (permission asked after the tap).
*/
function RemindersGroup() {
  const { data } = useReminders()
  const qc = useQueryClient()
  const save = useSaveReminders()
  const [note, setNote] = useState('')
  const r = t.reminders
  if (!data)
    return (
      <SkeletonGroup className="space-y-5 rounded-3xl bg-neutral-50 px-4 py-4">
        {REMINDER_KINDS.map((kind) => (
          <div key={kind} className="flex items-center gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-44 max-w-full" />
            </div>
            <Skeleton className="h-7 w-12" />
          </div>
        ))}
      </SkeletonGroup>
    )

  const update = (kind: ReminderKind, patch: Partial<ReminderConfig[ReminderKind]>) => {
    const prev = data
    const next = { ...data.config, [kind]: { ...data.config[kind], ...patch } }
    // The switch moves at once; it goes back only if the permission or the save fails (no waiting, no flicker).
    qc.setQueryData(['reminders'], { ...data, config: next })
    const revert = () => qc.setQueryData(['reminders'], prev)
    setNote('')
    if (!patch.on) return save.mutate(next, { onError: revert })
    // The iOS app schedules them itself (lib/reminders.ts): only the permission; the PWA subscribes to Web Push.
    ;(isNative ? allowReminders() : subscribeDevice())
      .then((res) => {
        if (res === 'ok') return save.mutate(next, { onError: revert })
        revert()
        setNote(res === 'denied' ? r.denied : r.homeOnly)
      })
      .catch(() => {
        revert()
        setNote(r.failed)
      })
  }

  const hint = note || save.error?.message || (isNative ? r.nativeNote : pushSupported() ? '' : r.homeOnly)
  return (
    <Card title={s.cards.when} note={hint || undefined}>
      {REMINDER_KINDS.map((kind) => {
        const { on, time } = data.config[kind]
        const text = r.kinds[kind]
        return (
          <li key={kind} className="flex items-center gap-3 py-2.5">
            <button type="button" role="switch" aria-checked={on} onClick={() => update(kind, { on: !on })} className="min-w-0 flex-1 text-left">
              <Text label={text.label} hint={text.hint} />
            </button>
            <TimeChip label={r.time(text.label)} value={time} on={on} onChange={(v) => update(kind, { time: v })} />
            <button type="button" tabIndex={-1} aria-hidden onClick={() => update(kind, { on: !on })} className="shrink-0">
              <Switch on={on} />
            </button>
          </li>
        )
      })}
    </Card>
  )
}

/*
  A reminder's time. The visible chip is ours (fixed width, the app's language: 18:00, not the phone's
  6:00 PM); the native time input lies over it, transparent, so a tap opens the system picker. iOS
  draws its own time inputs at the width of their text and repaints them badly after `invisible`.
  Always in the layout, hidden while off: switching never changes the row's width or height.
*/
function TimeChip({ label, value, on, onChange }: { label: string; value: string; on: boolean; onChange: (v: string) => void }) {
  const [h, m] = value.split(':').map(Number) as [number, number]
  const text = new Intl.DateTimeFormat(intl, { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m))
  return (
    <span className={`relative shrink-0 ${on ? '' : 'invisible'}`}>
      <span aria-hidden className="block w-20 rounded-lg bg-neutral-100 py-1.5 text-center text-sm font-semibold tabular-nums">
        {text}
      </span>
      <input
        type="time"
        aria-label={label}
        disabled={!on}
        tabIndex={on ? undefined : -1}
        value={value}
        onChange={(e) => TIME.test(e.target.value) && onChange(e.target.value)}
        // text-base: under 16px iOS zooms the page when the field takes focus.
        className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0"
      />
    </span>
  )
}

// In the browser only: the steps to add the app to the Home screen (lib/install.ts).
function InstallRow() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <ButtonRow label={t.install.row} hint={t.install.rowHint} onClick={() => setOpen(true)} />
      {open && <InstallSheet fromSettings onClose={() => setOpen(false)} />}
    </>
  )
}
