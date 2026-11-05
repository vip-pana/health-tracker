import { hc } from 'hono/client'
import type { AppType } from '@/server/app'
import { locale, t } from './i18n'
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
  // The language chosen in Impostazioni, not the browser's: the server writes emails, push messages and
  // coach replies in it (server/i18n.ts).
  headers: (): Record<string, string> => {
    const token = sessionToken()
    return { 'accept-language': locale, ...(token && { authorization: `Bearer ${token}` }) }
  },
  fetch: fetchWithSession,
}).api

// Hono RPC types every status a route can return; keep only the 2xx body and throw on the rest.
type SuccessBody<R> = R extends { ok: false } ? never : R extends { json(): Promise<infer T> } ? T : never

export async function unwrap<R extends { ok: boolean; status: number; json(): Promise<unknown> }>(res: R): Promise<SuccessBody<R>> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown }
    const known = (t.errors.codes as Record<string, string>)[String(body.error)]
    throw new Error(known ?? (typeof body.error === 'string' ? body.error : t.errors.status(res.status)))
  }
  return res.json() as Promise<SuccessBody<R>>
}
