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
import { Button, Field, Input, Segmented } from '@/web/components/ui'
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
import { isNative } from '@/web/lib/native'
import { isInstalled } from '@/web/lib/install'
import { InstallSheet } from '@/web/components/InstallApp'
import { REMINDER_KINDS, TIME, type ReminderKind } from '@/shared/reminders'
import { setThemeMode, themeMode, type ThemeMode } from '@/web/lib/theme'
import { intl, languageMode, setLanguageMode, t, type LanguageMode } from '@/web/lib/i18n'

export const Route = createFileRoute('/impostazioni')({ component: Settings })

/*
  Device preferences (theme, sounds, vibration) plus shortcuts to the profile and app upkeep.
  Reached from "Opzioni", the last item of the bottom bar; one screen, no scrolling.
*/
function Settings() {
  const [theme, setTheme] = useState<ThemeMode>(themeMode)
  const [language, setLanguage] = useState<LanguageMode>(languageMode)
  const [sound, setSound] = useState(() => !isMuted())
  const [haptics, setHapticsState] = useState(hapticsOn)
  const [overrun, setOverrunState] = useState(holdOverrun)
  const [push, setPushState] = useState(pushEnabled)
  const [pushNote, setPushNote] = useState('')
  const [updating, setUpdating] = useState(false)

  return (
    <Screen title="Impostazioni">
      {/* Fits a phone screen; on very short ones the groups scroll above the bottom bar. */}
      {/* The list runs down under the bottom bar (main's pb-28), so it scrolls behind it instead of stopping at a black strip. */}
      <div className="-mb-28 no-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto pb-[calc(7rem+env(safe-area-inset-bottom))]">
        <Group title="Aspetto">
          <Segmented
            value={theme}
            options={[
              { value: 'dark', label: 'Scuro' },
              { value: 'light', label: 'Chiaro' },
              { value: 'auto', label: 'Sistema' },
            ]}
            onChange={(v) => {
              setTheme(v)
              setThemeMode(v)
            }}
          />
          <p className="pt-1 text-xs font-semibold text-neutral-500">{t.settings.language}</p>
          <Segmented
            value={language}
            options={(['it', 'en', 'auto'] as const).map((value) => ({ value, label: t.settings.languages[value] }))}
            onChange={(v) => {
              setLanguage(v)
              setLanguageMode(v)
            }}
          />
        </Group>

        <Group title="Allenamento">
          <Toggle
            label="Suoni dei timer"
            hint="Ultimi secondi di recupero e tenute"
            on={sound}
            onChange={(v) => {
              setSound(v)
              setMuted(!v)
            }}
          />
          <Toggle
            label="Vibrazione"
            hint="Fine recupero, 3-2-1, slider fatica"
            on={haptics}
            onChange={(v) => {
              setHapticsState(v)
              setHaptics(v)
            }}
          />
          <Toggle
            label="Notifica a fine recupero"
            hint={pushNote || (pushSupported() ? 'Quando sei in un’altra app' : 'Solo con l’app aggiunta alla schermata Home')}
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
                  setPushNote(
                    r === 'ok'
                      ? 'Attive: ti ho mandato una prova'
                      : r === 'denied'
                        ? 'Permesso negato: abilitalo nelle impostazioni del telefono'
                        : 'Aggiungi l’app alla schermata Home',
                  )
                })
                .catch(() => setPushNote('Non riuscito: riprova'))
            }}
          />
          <Toggle
            label="Plank oltre il tempo"
            hint={overrun ? 'Il tempo continua finché premi Stop' : 'Si ferma da solo e parte il recupero'}
            on={overrun}
            onChange={(v) => {
              setOverrunState(v)
              setHoldOverrun(v)
            }}
          />
        </Group>

        <RemindersGroup />
        <AccountGroup />
        <Group title="Altro">
          <Row to="/profilo/modifica" label="Dati, obiettivo e preferenze" />
          <Row to="/benvenuto" label="Rifai la configurazione guidata" />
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
            <span className={updating ? 'block font-semibold text-accent-700' : 'block font-semibold'}>{updating ? 'Aggiorno l’app…' : 'Aggiorna l’app'}</span>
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
          <p className="text-[11px] text-neutral-500">
            Versione del {new Date(__BUILD_TIME__).toLocaleString(intl, { dateStyle: 'short', timeStyle: 'short' })}
          </p>
        </Group>
      </div>
    </Screen>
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
  const note = logoutOthers.data ? (logoutOthers.data.ended ? `Disconnessi ${logoutOthers.data.ended} dispositivi` : 'Nessun altro dispositivo connesso') : null
  return (
    <button
      type="button"
      disabled={logoutOthers.isPending}
      onClick={() =>
        ask('Uscire da tutti gli altri dispositivi?', { message: 'Resti connesso solo qui.', confirmLabel: 'Esci dagli altri', danger: false }).then(
          (ok) => ok && logoutOthers.mutate(),
        )
      }
      className="flex w-full items-center justify-between py-1.5 text-left text-sm font-semibold"
    >
      <span>
        Esci dagli altri dispositivi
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
        <GoogleButton purpose={{ kind: 'link' }} label="Collega Google" onToken={(t) => link.mutate(t)} />
        {error && <p className="pt-1 text-xs text-red-600">{error}</p>}
      </div>
    )
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="min-w-0">
        <span className="block font-semibold">Google collegato</span>
        <span className="block truncate text-[11px] text-neutral-500">{error ?? google}</span>
      </span>
      <button
        type="button"
        disabled={unlink.isPending}
        onClick={() =>
          ask('Scollegare Google?', { message: 'Potrai sempre entrare con un codice via email.', confirmLabel: 'Scollega' }).then((ok) => ok && unlink.mutate())
        }
        className="shrink-0 text-xs font-semibold text-neutral-500"
      >
        Scollega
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
      .then((json) => saveFile(`nunmollapp-dati-${new Date().toISOString().slice(0, 10)}.json`, json))
      .then(() => setState('idle'))
      .catch(() => setState('error'))
  }
  return (
    <button type="button" disabled={state === 'busy'} onClick={run} className="flex w-full items-center justify-between py-1.5 text-left text-sm font-semibold">
      <span>
        Scarica i miei dati
        <span className="block text-[11px] font-normal text-neutral-500">
          {state === 'busy' ? 'Preparo il file…' : state === 'error' ? 'Non riuscito: riprova' : 'Un file con tutto quello che l’app sa di te'}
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
  if (owner)
    return <p className="py-1.5 text-[11px] text-neutral-500">L’account principale non si elimina da qui: contiene i dati originali dell’app e gli inviti.</p>
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="py-1.5 text-left text-sm font-semibold text-red-600">
        Elimina account e dati
      </button>
      {open && (
        <Sheet title="Elimina account" onClose={() => setOpen(false)}>
          <div className="space-y-4">
            <p className="text-sm text-neutral-700">
              Spariscono subito profilo, pesate, misure, diario, piani, schede, allenamenti e chat con il coach; dalle copie di sicurezza entro 30 giorni. Non
              si può annullare. Se vuoi tenerne una copia, prima usa “Scarica i miei dati”.
            </p>
            {!sendCode.isSuccess ? (
              <>
                {sendCode.error && <p className="text-sm text-red-600">{sendCode.error.message}</p>}
                <Button type="button" variant="danger" disabled={sendCode.isPending} onClick={() => sendCode.mutate()} className="w-full">
                  {sendCode.isPending ? '…' : 'Mandami il codice per confermare'}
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
                <Field label="Codice ricevuto via email">
                  <Input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="text-center font-display text-2xl tracking-[0.4em]"
                    required
                  />
                </Field>
                {del.error && <p className="text-sm text-red-600">{del.error.message}</p>}
                <Button type="submit" variant="danger" disabled={del.isPending || code.length < 6} className="w-full">
                  {del.isPending ? '…' : 'Elimina tutto'}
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
        const r = await shareText('Invito a NunMollapp', `Ti invito su NunMollapp, l’app per alimentazione e allenamento: ${link}`)
        setNote(r === 'copied' ? 'Link copiato: mandalo a chi vuoi (vale una volta, 14 giorni)' : 'Il link vale una volta, per 14 giorni')
      },
      onError: (e) => setNote(e.message),
    })

  return (
    <Group title="Account">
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
            {create.isPending ? 'Creo l’invito…' : 'Invita un amico'}
            <span className="block text-[11px] font-normal text-neutral-500">
              {note || (joined || open ? `${joined} iscritti · ${open} inviti aperti` : 'Un link per iscriversi, valido una volta')}
            </span>
          </span>
          <span className="text-neutral-400">›</span>
        </button>
      )}
      <LogoutOthersRow />
      <ExportRow />
      <Link to="/privacy" className="flex items-center justify-between py-1.5 text-sm font-semibold">
        Informativa privacy
        <span className="text-neutral-400">›</span>
      </Link>
      <button
        type="button"
        onClick={() =>
          ask('Uscire da questo account?', { confirmLabel: 'Esci', danger: false }).then(async (ok) => {
            if (!ok) return
            await logout()
            qc.clear()
            navigate({ to: '/accedi' })
          })
        }
        className="py-1.5 text-left text-sm font-semibold text-red-600"
      >
        Esci
      </button>
      {me.data && <DeleteAccountRow owner={me.data.isAdmin} />}
    </Group>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5 rounded-3xl bg-neutral-50 px-4 py-3">
      <p className="text-[11px] font-bold tracking-wider text-accent-600 uppercase">{title}</p>
      {children}
    </div>
  )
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
  const save = useSaveReminders()
  const [note, setNote] = useState('')
  const r = t.reminders
  if (!data) return null

  const update = (kind: ReminderKind, patch: Partial<ReminderConfig[ReminderKind]>) => {
    const next = { ...data.config, [kind]: { ...data.config[kind], ...patch } }
    if (!patch.on) return save.mutate(next)
    setNote('…')
    subscribeDevice()
      .then((res) => {
        setNote(res === 'ok' ? '' : res === 'denied' ? r.denied : isNative ? r.nativeOnly : r.homeOnly)
        if (res === 'ok') save.mutate(next)
      })
      .catch(() => setNote(r.failed))
  }

  const hint = note || save.error?.message || (isNative ? r.nativeOnly : pushSupported() ? '' : r.homeOnly)
  return (
    <Group title={r.title}>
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
            {on && (
              <input
                type="time"
                aria-label={r.time(text.label)}
                value={time}
                onChange={(e) => TIME.test(e.target.value) && update(kind, { time: e.target.value })}
                className="shrink-0 rounded-lg bg-neutral-100 px-2 py-1 text-sm font-semibold tabular-nums"
              />
            )}
            <button type="button" tabIndex={-1} aria-hidden onClick={() => update(kind, { on: !on })} className="shrink-0">
              <Switch on={on} />
            </button>
          </div>
        )
      })}
    </Group>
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
