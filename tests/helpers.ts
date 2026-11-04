import { app } from '@/server/app'
import type { Email } from '@/server/email'

// Every email the app "sent" during the tests (tests/setup.ts routes them here).
export const outbox: Email[] = []

// Signed out by default (authorization ''), or as the user of `token`. Without `token: undefined`
// tests/setup.ts signs the request in as user 1.
export const post = (path: string, body: unknown, token: string | null | undefined = null, headers: Record<string, string> = {}) =>
  app.request(`/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token !== undefined && { authorization: token ? `Bearer ${token}` : '' }), ...headers },
    body: JSON.stringify(body),
  })

// The email "sent" just now runs in the background: give it a tick.
export const settle = () => new Promise((r) => setTimeout(r, 10))

/** The 6-digit code and the link token of the latest email to `to`. */
export function lastCode(to: string) {
  const address = to.trim().toLowerCase()
  const mail = outbox.findLast((e) => e.to === address)
  return { code: mail?.subject.match(/^(\d{6})/)?.[1], link: mail?.text.match(/\/entra\/([\w-]+)/)?.[1], mail }
}

/** A friend signs up the way a person would: invite from the owner, email + boxes, the code from the email. */
export async function signUpFriend(email: string, extra: Record<string, string> = {}) {
  const { code: invite } = (await (await app.request('/api/auth/invites', { method: 'POST' })).json()) as { code: string }
  await post('/auth/signup/start', { code: invite, email, consent: true, adult: true }, null, extra)
  await settle()
  const { code } = lastCode(email)
  const { token } = (await (await post('/auth/signup/verify', { email, code }, null, extra)).json()) as { token: string }
  const me = (await (await app.request('/api/auth/me', { headers: { authorization: `Bearer ${token}` } })).json()) as { id: number }
  return { token, id: me.id }
}

/** Sign in with an emailed code. */
export async function loginWithCode(email: string, headers: Record<string, string> = {}) {
  await post('/auth/email/start', { email }, null, headers)
  await settle()
  const res = await post('/auth/email/verify', { email, code: lastCode(email).code }, null, headers)
  return ((await res.json()) as { token?: string }).token
}
