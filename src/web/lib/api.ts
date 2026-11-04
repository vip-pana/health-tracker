import { hc } from 'hono/client'
import type { AppType } from '@/server/app'
import { forgetSession, sessionToken } from './session'

/*
  Where the server is. Empty in the PWA (same origin: the server also serves the app). The iOS app is
  loaded from the phone itself, so its build sets VITE_API_URL to the server (.env.native).
  Every request goes through `api`, which adds the session token (lib/session.ts).
*/
const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

/** Where the web app lives, for links meant for other people (invites): the server, also from the iOS app. */
export const webAppUrl = () => API_URL || location.origin

// A 401 outside /auth means the session is gone (logged out elsewhere, expired): back to the login page.
const fetchWithSession = async (input: RequestInfo | URL, init?: RequestInit) => {
  const res = await fetch(input, init)
  if (res.status === 401 && !String(input instanceof Request ? input.url : input).includes('/api/auth/')) {
    forgetSession()
    if (!location.pathname.startsWith('/accedi')) location.assign('/accedi')
  }
  return res
}

export const api = hc<AppType>(`${API_URL}/`, {
  headers: (): Record<string, string> => {
    const token = sessionToken()
    return token ? { authorization: `Bearer ${token}` } : {}
  },
  fetch: fetchWithSession,
}).api

const ERRORS: Record<string, string> = {
  barcode_exists: 'Esiste già un prodotto con questo barcode',
  label_reader_disabled: 'Lettura etichetta non configurata (manca REGOLO_API_KEY)',
  image_too_large: 'Immagine troppo grande',
  not_found: 'Non trovato',
  exercise_exists: 'Esiste già un esercizio con questo nome',
  exercise_not_found: 'Esercizio non trovato',
  coach_disabled: 'Coach non configurato (manca REGOLO_API_KEY)',
  coach_busy: 'Il coach sta già preparando una proposta: aspetta che finisca',
  coach_daily_limit: 'Limite di proposte del coach raggiunto per oggi: riprova domani',
  coach_app_limit: 'Il coach ha raggiunto il limite giornaliero dell’app: riprova domani',
  too_large: 'Richiesta troppo grande',
  coach_chat_limit: 'Limite di messaggi al coach raggiunto per oggi: riprova domani',
  not_a_draft: 'La proposta non è più una bozza',
  not_failed: 'Questa proposta non è in errore',
  empty_measurements: 'Inserisci almeno una misura',
  profile_incomplete: 'Completa il profilo e registra almeno una pesata',
  unauthorized: 'Sessione scaduta: accedi di nuovo',
  wrong_credentials: 'Email o password sbagliate',
  too_many_attempts: 'Troppi tentativi: riprova tra un quarto d’ora',
  invite_invalid: 'Invito non valido: è già stato usato o è scaduto',
  email_taken: 'Esiste già un account con questa email',
  already_set_up: 'L’account principale esiste già: accedi',
  forbidden: 'Non hai i permessi per farlo',
  wrong_password: 'La password non è giusta',
  link_invalid: 'Link non valido: è già stato usato o è scaduto. Chiedine uno nuovo',
  too_many_emails: 'Ti abbiamo già mandato diverse email: riprova tra un’ora',
  owner_cannot_delete: 'L’account principale non si può eliminare da qui',
  google_invalid: 'Accesso con Google non valido: riprova',
  google_not_registered: 'Nessun account con questo Google: iscriviti con un invito, oppure accedi con email e password e collega Google dalle Impostazioni',
  google_taken: 'Questo account Google è già collegato a un altro utente',
  google_no_password: 'Il tuo account non ha una password: senza Google non potresti più entrare. Impostane una prima di scollegare Google',
  setup_tailnet_only: 'L’account principale si crea solo dalla rete di casa (Tailscale)',
}

// Hono RPC types every status a route can return; keep only the 2xx body and throw on the rest.
type SuccessBody<R> = R extends { ok: false } ? never : R extends { json(): Promise<infer T> } ? T : never

export async function unwrap<R extends { ok: boolean; status: number; json(): Promise<unknown> }>(res: R): Promise<SuccessBody<R>> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown }
    throw new Error(ERRORS[String(body.error)] ?? (typeof body.error === 'string' ? body.error : `Errore ${res.status}`))
  }
  return res.json() as Promise<SuccessBody<R>>
}
