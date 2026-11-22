import { CodeInput } from '@/web/components/CodeInput'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ask } from '@/web/components/Confirm'
import { exportMyData, logout, useCreateInvite, useDeleteAccount, useGoogleLink, useInvites, useLogoutOthers, useMe, useSendDeleteCode } from '@/web/lib/auth'
import { GoogleButton } from '@/web/components/GoogleButton'
import { Sheet } from '@/web/components/Sheet'
import { webAppUrl } from '@/web/lib/api'
import { saveFile, shareText } from '@/web/lib/share'
import { useState, type ReactNode } from 'react'
import { Screen } from '@/web/components/Pager'
import { Button, Segmented } from '@/web/components/ui'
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

/*
  Like a phone's settings: a short list of groups (Aspetto, Allenamento, Promemoria, Account, App),
  each with a line saying what is set; a tap opens that group on its own page. Reached from "Opzioni".
*/
function Settings() {
  const { s: section } = Route.useSearch()
  if (!section) return <SettingsList />
  const titles: Record<Section, string> = { aspetto: s.appearance, allenamento: s.training, promemoria: t.reminders.title, account: s.account, app: s.other }
  return (
    <Screen
      title={titles[section]}
      action={
        <Link to="/impostazioni" className="shrink-0 rounded-full bg-neutral-100 px-4 py-2 text-xs font-bold tracking-wide uppercase">
          {s.back}
        </Link>
      }
    >
      {/* The group runs down under the bottom bar (main's pb-28), so it scrolls behind it instead of stopping at a black strip. */}
      <div className="-mb-28 no-scrollbar min-h-0 flex-1 overflow-y-auto pb-[calc(7rem+env(safe-area-inset-bottom))]">
        {section === 'aspetto' && <AppearanceGroup />}
        {section === 'allenamento' && <TrainingGroup />}
        {section === 'promemoria' && <RemindersGroup />}
        {section === 'account' && <AccountGroup />}
        {section === 'app' && <AppGroup />}
      </div>
    </Screen>
  )
}

// The list of groups, each with what is set now (theme and language, reminders on, the account's email).
function SettingsList() {
  const me = useMe()
  const reminders = useReminders()
  const on = reminders.data ? REMINDER_KINDS.filter((k) => reminders.data.config[k].on).length : null
  const rows: { section: Section; title: string; detail: string }[] = [
    { section: 'aspetto', title: s.appearance, detail: `${s.themes[themeMode()]} · ${t.settings.languages[languageMode()]}` },
    { section: 'allenamento', title: s.training, detail: s.trainingDetail },
    { section: 'promemoria', title: t.reminders.title, detail: on === null ? '…' : s.remindersOn(on) },
    { section: 'account', title: s.account, detail: me.data?.email ?? '…' },
    { section: 'app', title: s.other, detail: s.otherDetail },
  ]
  return (
    <Screen title={s.title}>
      <ul className="divide-y divide-neutral-200 rounded-3xl bg-neutral-50 px-4">
        {rows.map((r) => (
          <li key={r.section}>
            <Link to="/impostazioni" search={{ s: r.section }} className="flex items-center gap-3 py-3.5 transition active:opacity-60">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{r.title}</span>
                <span className="block truncate text-xs text-neutral-500">{r.detail}</span>
              </span>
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
            </Link>
          </li>
        ))}
      </ul>
    </Screen>
  )
}

function AppearanceGroup() {
  const [theme, setTheme] = useState<ThemeMode>(themeMode)
  const [language, setLanguage] = useState<LanguageMode>(languageMode)
  return (
    <Group>
      <p className="text-xs font-semibold text-neutral-500">{s.theme}</p>
      <Segmented
        value={theme}
        options={(['dark', 'light', 'auto'] as const).map((value) => ({ value, label: s.themes[value] }))}
        onChange={(v) => {
          setTheme(v)
          setThemeMode(v)
        }}
      />
      <p className="pt-2 text-xs font-semibold text-neutral-500">{t.settings.language}</p>
      <Segmented
        value={language}
        options={(['it', 'en', 'auto'] as const).map((value) => ({ value, label: t.settings.languages[value] }))}
        onChange={(v) => {
          setLanguage(v)
          setLanguageMode(v)
        }}
      />
    </Group>
  )
}

function TrainingGroup() {
  const [sound, setSound] = useState(() => !isMuted())
  const [haptics, setHapticsState] = useState(hapticsOn)
  const [overrun, setOverrunState] = useState(holdOverrun)
  const [push, setPushState] = useState(pushEnabled)
  const [pushNote, setPushNote] = useState('')
  return (
    <Group>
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
      <Toggle
        label={s.overrun.label}
        hint={overrun ? s.overrun.on : s.overrun.off}
        on={overrun}
        onChange={(v) => {
          setOverrunState(v)
          setHoldOverrun(v)
        }}
      />
    </Group>
  )
}

// Profile shortcuts and app upkeep (install, force update, version).
function AppGroup() {
  const [updating, setUpdating] = useState(false)
  return (
    <Group>
      <Row to="/profilo/modifica" label={s.editProfile} />
      <Row to="/benvenuto" label={s.redoSetup} />
      {!isInstalled() && <InstallRow />}
      {/* Also in the iOS app: it loads its pages from the server, so reloading picks up a new release. */}
      <button
        type="button"
        disabled={updating}
        onClick={() => {
          setUpdating(true)
          void forceUpdate()
        }}
        className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between rounded-xl px-2 py-1.5 text-left text-sm transition active:scale-[0.98] active:bg-neutral-100 disabled:opacity-100"
      >
        <span className={updating ? 'block font-semibold text-accent-700' : 'block font-semibold'}>{updating ? s.updating : s.update}</span>
        {/* Spins while the cache is dropped and the new version loads. */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className={updating ? 'size-5 animate-spin text-accent-600' : 'size-5 text-neutral-400'}
        >
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <path d="M21 3v6h-6" />
        </svg>
      </button>
      <p className="text-[11px] text-neutral-500">{s.version(new Date(__BUILD_TIME__).toLocaleString(intl, { dateStyle: 'short', timeStyle: 'short' }))}</p>
    </Group>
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

// Sign out every device but this one (a lost phone, a shared computer).
function LogoutOthersRow() {
  const logoutOthers = useLogoutOthers()
  const l = s.logoutOthers
  const note = logoutOthers.data ? (logoutOthers.data.ended ? l.ended(logoutOthers.data.ended) : l.none) : null
  return (
    <button
      type="button"
      disabled={logoutOthers.isPending}
      onClick={() => ask(l.ask, { message: l.askMessage, confirmLabel: l.confirm, danger: false }).then((ok) => ok && logoutOthers.mutate())}
      className="flex w-full items-center justify-between py-1.5 text-left text-sm font-semibold"
    >
      <span>
        {l.label}
        {(note ?? logoutOthers.error?.message) && <span className="block text-[11px] font-normal text-neutral-500">{note ?? logoutOthers.error?.message}</span>}
      </span>
      <span className="text-neutral-400">›</span>
    </button>
  )
}

// Google linked to this account: sign in with one tap (the email code always works too).
function GoogleRow({ google }: { google: string | null }) {
  const { link, unlink } = useGoogleLink()
  const error = (link.error ?? unlink.error)?.message
  if (!google)
    return (
      <div className="py-1">
        <GoogleButton purpose={{ kind: 'link' }} label={s.google.link} onToken={(token) => link.mutate(token)} />
        {error && <p className="pt-1 text-xs text-red-600">{error}</p>}
      </div>
    )
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="min-w-0">
        <span className="block font-semibold">{s.google.linked}</span>
        <span className="block truncate text-[11px] text-neutral-500">{error ?? google}</span>
      </span>
      <button
        type="button"
        disabled={unlink.isPending}
        onClick={() => ask(s.google.ask, { message: s.google.askMessage, confirmLabel: s.google.unlink }).then((ok) => ok && unlink.mutate())}
        className="shrink-0 text-xs font-semibold text-neutral-500"
      >
        {s.google.unlink}
      </button>
    </div>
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
    <button type="button" disabled={state === 'busy'} onClick={run} className="flex w-full items-center justify-between py-1.5 text-left text-sm font-semibold">
      <span>
        {s.export.label}
        <span className="block text-[11px] font-normal text-neutral-500">
          {state === 'busy' ? s.export.busy : state === 'error' ? s.export.failed : s.export.hint}
        </span>
      </span>
      <span className="text-neutral-400">›</span>
    </button>
  )
}

// GDPR erasure (and withdrawing consent): the account and all its data, after a code sent by email. Not for the owner.
function DeleteAccountRow({ owner }: { owner: boolean }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const sendCode = useSendDeleteCode()
  const del = useDeleteAccount()
  const d = s.deleteAccount
  if (owner) return <p className="py-1.5 text-[11px] text-neutral-500">{d.owner}</p>
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="py-1.5 text-left text-sm font-semibold text-red-600">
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

// Who is signed in, invites (owner only) and sign-out.
function AccountGroup() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const me = useMe()
  const invites = useInvites(!!me.data?.isAdmin)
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
    <Group>
      <p className="truncate py-1 text-sm text-neutral-600">{me.data?.email ?? '…'}</p>
      {me.data && <GoogleRow google={me.data.google} />}
      {me.data?.isAdmin && (
        <button
          type="button"
          disabled={create.isPending}
          onClick={invite}
          className="flex w-full items-center justify-between py-1.5 text-left text-sm font-semibold"
        >
          <span>
            {create.isPending ? s.invite.creating : s.invite.label}
            <span className="block text-[11px] font-normal text-neutral-500">{note || (joined || open ? s.invite.counts(joined, open) : s.invite.hint)}</span>
          </span>
          <span className="text-neutral-400">›</span>
        </button>
      )}
      <LogoutOthersRow />
      <ExportRow />
      <Link to="/privacy" className="flex items-center justify-between py-1.5 text-sm font-semibold">
        {s.privacy}
        <span className="text-neutral-400">›</span>
      </Link>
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
        className="py-1.5 text-left text-sm font-semibold text-red-600"
      >
        {s.logout.label}
      </button>
      {me.data && <DeleteAccountRow owner={me.data.isAdmin} />}
    </Group>
  )
}

// One settings page's card (its title is the page's).
function Group({ children }: { children: ReactNode }) {
  return <div className="space-y-2 rounded-3xl bg-neutral-50 px-4 py-3">{children}</div>
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex w-full items-center justify-between gap-3 py-0.5 text-left"
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-neutral-500">{hint}</span>
      </span>
      <Switch on={on} />
    </button>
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
  if (!data) return null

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
    <Group>
      {hint && <p className="text-xs text-neutral-500">{hint}</p>}
      {REMINDER_KINDS.map((kind) => {
        const { on, time } = data.config[kind]
        const text = r.kinds[kind]
        return (
          <div key={kind} className="flex items-center gap-3 py-0.5">
            <button type="button" role="switch" aria-checked={on} onClick={() => update(kind, { on: !on })} className="min-w-0 flex-1 text-left">
              <span className="block text-sm font-semibold">{text.label}</span>
              <span className="block text-xs text-neutral-500">{text.hint}</span>
            </button>
            <TimeChip label={r.time(text.label)} value={time} on={on} onChange={(v) => update(kind, { time: v })} />
            <button type="button" tabIndex={-1} aria-hidden onClick={() => update(kind, { on: !on })} className="shrink-0">
              <Switch on={on} />
            </button>
          </div>
        )
      })}
    </Group>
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
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center justify-between py-1.5 text-left text-sm font-semibold">
        <span>
          {t.install.row}
          <span className="block text-[11px] font-normal text-neutral-500">{t.install.rowHint}</span>
        </span>
        <span className="text-neutral-400">›</span>
      </button>
      {open && <InstallSheet fromSettings onClose={() => setOpen(false)} />}
    </>
  )
}

function Row({ to, label }: { to: '/profilo/modifica' | '/benvenuto'; label: string }) {
  return (
    <Link to={to} className="flex items-center justify-between py-1.5 text-sm font-semibold">
      {label}
      <span className="text-neutral-400">›</span>
    </Link>
  )
}
