import type { Context } from 'hono'

/*
  Wrong guesses (passwords, invite codes), counted in memory for 15 minutes; a restart only resets them.
  - per email + address: 10 wrong passwords. Someone who only knows your email cannot lock you out from
    everywhere, only themselves;
  - per address: 30 wrong passwords or invite codes, whatever the email;
  - per email, from the internet only: 50, against guessing from many addresses at once. Requests from
    the tailnet skip this one, so the owner always has a way in.
  Behind the Cloudflare tunnel every request reaches the app from localhost: the visitor's address is
  in CF-Connecting-IP, which Cloudflare sets (and overwrites if a visitor sends it). Requests without it
  come from the tailnet.
  An attempt is recorded before the password is checked and dropped if it was right, so a burst of
  parallel requests cannot get past the counter while the checks are running.
*/
const WINDOW = 15 * 60_000
const LIMITS = { pair: 10, ip: 30, email: 50 }
const misses = new Map<string, number[]>()

const recent = (key: string) => (misses.get(key) ?? []).filter((t) => Date.now() - t < WINDOW)

// Old entries go away on their own (random emails would otherwise grow the map forever).
setInterval(() => {
  for (const [k, v] of misses) {
    const keep = v.filter((t) => Date.now() - t < WINDOW)
    if (keep.length) misses.set(k, keep)
    else misses.delete(k)
  }
}, 5 * 60_000).unref()

export const fromTailnet = (c: Context) => !c.req.header('cf-connecting-ip')

const keysFor = (c: Context, email?: string) => {
  const ip = `ip:${c.req.header('cf-connecting-ip') ?? 'tailnet'}`
  if (!email) return { ip, all: [ip] }
  const pair = `pair:${email}|${ip}`
  const mail = `email:${email}`
  return { ip, pair, mail, all: fromTailnet(c) ? [ip, pair] : [ip, pair, mail] }
}

/** True when this address (and, with an email, this email) has guessed wrong too often. */
export function throttled(c: Context, email?: string) {
  const k = keysFor(c, email)
  if (recent(k.ip).length >= LIMITS.ip) return true
  if (!k.pair) return false
  if (recent(k.pair).length >= LIMITS.pair) return true
  return !fromTailnet(c) && recent(k.mail).length >= LIMITS.email
}

/** Count an attempt now; call the returned function if it turns out right, to take it back. */
export function attempt(c: Context, email?: string) {
  const at = Date.now()
  const keys = keysFor(c, email).all
  for (const k of keys) misses.set(k, [...recent(k), at])
  return () => {
    for (const k of keys) {
      const left = recent(k).filter((t) => t !== at)
      if (left.length) misses.set(k, left)
      else misses.delete(k)
    }
  }
}
