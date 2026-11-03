import { hc } from 'hono/client'
import type { AppType } from '@/server/app'

/*
  Where the server is. Empty in the PWA (same origin: the server also serves the app). The native app
  (planned, Capacitor) is loaded from the phone itself, so its build sets VITE_API_URL to the server,
  e.g. https://health-tracker.tail134f9a.ts.net. Every request goes through `api`: when login arrives,
  the auth header is added here and nowhere else.
*/
const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export const api = hc<AppType>(`${API_URL}/`).api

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
  coach_chat_limit: 'Limite di messaggi al coach raggiunto per oggi: riprova domani',
  not_a_draft: 'La proposta non è più una bozza',
  not_failed: 'Questa proposta non è in errore',
  empty_measurements: 'Inserisci almeno una misura',
  profile_incomplete: 'Completa il profilo e registra almeno una pesata',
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
