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

/** No answer from the server: no connection, or one so weak the request gave up (see lib/offline.ts). */
export class OfflineError extends Error {
  constructor() {
    super(t.errors.offline)
  }
}

// A 401 outside /auth means the session is gone (logged out elsewhere, expired): back to the login page.
const fetchWithSession = async (input: RequestInfo | URL, init?: RequestInit) => {
  let res: Response
  try {
    res = await fetch(input, init)
  } catch (e) {
    // fetch only throws when no answer came back (offline, DNS, timeout): a server error is a response.
    // A request the page cancelled stays an AbortError for React Query; a timeout (lib/offline.ts) is offline.
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new OfflineError()
  }
  // No server behind the proxy: Cloudflare answers for it (its HTML error pages, 52x/530 when victus is
  // down, 502 when the app is). As good as no answer, so offline reads fall back to the copy kept on the
  // phone. The server's own 502/503 (coach unavailable) are JSON and stay errors.
  if (res.status >= 502 && !res.headers.get('content-type')?.includes('application/json')) throw new OfflineError()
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
export type SuccessBody<R> = R extends { ok: false } ? never : R extends { json(): Promise<infer T> } ? T : never

export async function unwrap<R extends { ok: boolean; status: number; json(): Promise<unknown> }>(res: R): Promise<SuccessBody<R>> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown }
    const known = (t.errors.codes as Record<string, string>)[String(body.error)]
    throw new Error(known ?? (typeof body.error === 'string' ? body.error : t.errors.status(res.status)))
  }
  return res.json() as Promise<SuccessBody<R>>
}
