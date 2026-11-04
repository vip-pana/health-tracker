import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ask } from '@/web/components/Confirm'
import {
  exportMyData,
  logout,
  useChangePassword,
  useCreateInvite,
  useDeleteAccount,
  useGoogleLink,
  useInvites,
  useLogoutOthers,
  useMe,
  useResendVerification,
} from '@/web/lib/auth'
import { GoogleButton } from '@/web/components/GoogleButton'
import { Sheet } from '@/web/components/Sheet'
import { webAppUrl } from '@/web/lib/api'
import { saveFile, shareText } from '@/web/lib/share'
import { useState, type ReactNode } from 'react'
import { Screen } from '@/web/components/Pager'
import { Button, Field, PasswordInput, Segmented } from '@/web/components/ui'
import { hapticsOn, setHaptics } from '@/web/lib/haptics'
import { isMuted, setMuted } from '@/web/lib/sound'
import { holdOverrun, setHoldOverrun } from '@/web/lib/workout-prefs'
import { disablePush, enablePush, pushEnabled, pushSupported, testPush } from '@/web/lib/push'
import { setThemeMode, themeMode, type ThemeMode } from '@/web/lib/theme'

export const Route = createFileRoute('/impostazioni')({ component: Settings })

/*
  Device preferences (theme, sounds, vibration) plus shortcuts to the profile and app upkeep.
  Reached from the gear next to the area tabs; one screen, no scrolling.
*/
function Settings() {
  const [theme, setTheme] = useState<ThemeMode>(themeMode)
  const [sound, setSound] = useState(() => !isMuted())
  const [haptics, setHapticsState] = useState(hapticsOn)
  const [overrun, setOverrunState] = useState(holdOverrun)
  const [push, setPushState] = useState(pushEnabled)
  const [pushNote, setPushNote] = useState('')
  const [updating, setUpdating] = useState(false)

  return (
    <Screen title="Impostazioni">
      {/* Fits a phone screen; on very short ones the groups scroll above the bottom bar. */}
      <div className="no-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto">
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

        <AccountGroup />
        <Group title="Altro">
          <Row to="/profilo/modifica" label="Dati, obiettivo e preferenze" />
          <Row to="/benvenuto" label="Rifai la configurazione guidata" />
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
            Versione del {new Date(__BUILD_TIME__).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}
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

// Change the password: the current one is needed; every other device is signed out.
function PasswordRow({ hasPassword }: { hasPassword: boolean }) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [done, setDone] = useState(false)
  const change = useChangePassword()
  const close = () => {
    setOpen(false)
    setCurrent('')
    setNext('')
    change.reset()
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center justify-between py-1.5 text-left text-sm font-semibold">
        <span>
          {hasPassword ? 'Cambia password' : 'Imposta una password'}
          {done && <span className="block text-[11px] font-normal text-neutral-500">Password salvata: gli altri dispositivi sono stati disconnessi</span>}
          {!hasPassword && !done && <span className="block text-[11px] font-normal text-neutral-500">Ora entri solo con Google</span>}
        </span>
        <span className="text-neutral-400">›</span>
      </button>
      {open && (
        <Sheet title={hasPassword ? 'Cambia password' : 'Imposta una password'} onClose={close}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              change.mutate(
                { current, next },
                {
                  onSuccess: () => {
                    setDone(true)
                    close()
                  },
                },
              )
            }}
          >
            {hasPassword && (
              <Field label="Password attuale">
                <PasswordInput autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
              </Field>
            )}
            <Field label="Nuova password" hint="almeno 8 caratteri">
              <PasswordInput autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
            </Field>
            <p className="text-xs text-neutral-500">Gli altri dispositivi verranno disconnessi; questo resta connesso.</p>
            {change.error && <p className="text-sm text-red-600">{change.error.message}</p>}
            <Button type="submit" disabled={change.isPending} className="w-full">
              {change.isPending ? '…' : 'Cambia password'}
            </Button>
          </form>
        </Sheet>
      )}
    </>
  )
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

// Google linked to this account: sign in with one tap. Unlinking needs a password to fall back on.
function GoogleRow({ google, hasPassword }: { google: string | null; hasPassword: boolean }) {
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
      {hasPassword && (
        <button
          type="button"
          disabled={unlink.isPending}
          onClick={() =>
            ask('Scollegare Google?', { message: 'Potrai sempre entrare con email e password.', confirmLabel: 'Scollega' }).then((ok) => ok && unlink.mutate())
          }
          className="shrink-0 text-xs font-semibold text-neutral-500"
        >
          Scollega
        </button>
      )}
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

// GDPR erasure (and withdrawing consent): the account and all its data, after the password. Not for the owner.
function DeleteAccountRow({ owner, hasPassword }: { owner: boolean; hasPassword: boolean }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const del = useDeleteAccount()
  if (!owner && !hasPassword)
    return <p className="py-1.5 text-[11px] text-neutral-500">Per eliminare l’account imposta prima una password (serve a confermare che sei tu).</p>
  if (owner)
    return <p className="py-1.5 text-[11px] text-neutral-500">L’account principale non si elimina da qui: contiene i dati originali dell’app e gli inviti.</p>
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="py-1.5 text-left text-sm font-semibold text-red-600">
        Elimina account e dati
      </button>
      {open && (
        <Sheet title="Elimina account" onClose={() => setOpen(false)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              del.mutate(password, {
                onSuccess: () => {
                  qc.clear()
                  navigate({ to: '/accedi' })
                },
              })
            }}
          >
            <p className="text-sm text-neutral-700">
              Spariscono subito profilo, pesate, misure, diario, piani, schede, allenamenti e chat con il coach; dalle copie di sicurezza entro 30 giorni. Non
              si può annullare. Se vuoi tenerne una copia, prima usa “Scarica i miei dati”.
            </p>
            <Field label="Password, per conferma">
              <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            {del.error && <p className="text-sm text-red-600">{del.error.message}</p>}
            <Button type="submit" variant="danger" disabled={del.isPending || !password} className="w-full">
              {del.isPending ? '…' : 'Elimina tutto'}
            </Button>
          </form>
        </Sheet>
      )}
    </>
  )
}

// The address is not confirmed yet: without it a forgotten password cannot be recovered.
function VerifyEmailRow() {
  const resend = useResendVerification()
  return (
    <button
      type="button"
      disabled={resend.isPending || resend.isSuccess}
      onClick={() => resend.mutate()}
      className="flex w-full items-center justify-between py-1.5 text-left text-sm font-semibold"
    >
      <span>
        Email non confermata
        <span className="block text-[11px] font-normal text-neutral-500">
          {resend.isSuccess
            ? 'Link inviato: controlla la posta (vale 24 ore)'
            : (resend.error?.message ?? 'Serve per recuperare la password. Tocca per ricevere di nuovo il link')}
        </span>
      </span>
      <span className="text-neutral-400">›</span>
    </button>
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
      {me.data && !me.data.emailVerified && <VerifyEmailRow />}
      {me.data && <GoogleRow google={me.data.google} hasPassword={me.data.hasPassword} />}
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
      {me.data && <PasswordRow hasPassword={me.data.hasPassword} />}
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
      {me.data && <DeleteAccountRow owner={me.data.isAdmin} hasPassword={me.data.hasPassword} />}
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
      <span
        className={
          on ? 'flex h-7 w-12 shrink-0 items-center rounded-full bg-accent-600 p-1' : 'flex h-7 w-12 shrink-0 items-center rounded-full bg-neutral-200 p-1'
        }
      >
        <span className={on ? 'size-5 translate-x-5 rounded-full bg-black transition' : 'size-5 rounded-full bg-neutral-500 transition'} />
      </span>
    </button>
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
