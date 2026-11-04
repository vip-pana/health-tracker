import type { Context } from 'hono'
import { sendEmail } from '../email'

/*
  The two emails the app sends, in Italian, plain text (no tracking, no images). Links point at the
  site: PUBLIC_URL if set (https://nunmollapp.com in production), otherwise the address the request
  came to (behind the tunnel, Host is the public domain).
*/
const siteUrl = (c: Context) => {
  const fixed = process.env.PUBLIC_URL?.replace(/\/$/, '')
  if (fixed) return fixed
  const url = new URL(c.req.url)
  return `${c.req.header('x-forwarded-proto') ?? url.protocol.replace(':', '')}://${c.req.header('host') ?? url.host}`
}

export const sendResetEmail = (c: Context, to: string, token: string) =>
  sendEmail({
    to,
    subject: 'Reimposta la password di NunMollapp',
    text: [
      'Ciao,',
      '',
      'hai chiesto di reimpostare la password di NunMollapp. Apri questo link per sceglierne una nuova (vale 30 minuti e una volta sola):',
      '',
      `${siteUrl(c)}/reimposta/${token}`,
      '',
      'Se non sei stato tu, ignora questa email: la tua password resta quella di prima.',
      '',
      'NunMollapp',
    ].join('\n'),
  })

export const sendVerifyEmail = (c: Context, to: string, token: string) =>
  sendEmail({
    to,
    subject: 'Conferma la tua email per NunMollapp',
    text: [
      'Ciao,',
      '',
      'conferma che questo indirizzo è tuo aprendo il link (vale 24 ore). Così, se un giorno dimentichi la password, potrai recuperarla:',
      '',
      `${siteUrl(c)}/verifica/${token}`,
      '',
      'Se non ti sei iscritto a NunMollapp, ignora questa email.',
      '',
      'NunMollapp',
    ].join('\n'),
  })
