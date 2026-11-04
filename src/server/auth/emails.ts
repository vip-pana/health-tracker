import type { Context } from 'hono'
import { sendEmail } from '../email'
import type { EmailCode } from './accounts'

/*
  The emails the app sends: Italian, plain text, no tracking. Each carries the 6-digit code (typed in the
  app: on an iPhone the Home-screen app cannot receive a link) and, to sign in or up, a link for one tap
  from a computer. Links point at PUBLIC_URL (https://nunmollapp.com) or the address the request came to.
*/
const siteUrl = (c: Context) => {
  const fixed = process.env.PUBLIC_URL?.replace(/\/$/, '')
  if (fixed) return fixed
  const url = new URL(c.req.url)
  return `${c.req.header('x-forwarded-proto') ?? url.protocol.replace(':', '')}://${c.req.header('host') ?? url.host}`
}

const TEXT = {
  login: { subject: (code: string) => `${code} è il tuo codice per entrare in NunMollapp`, intro: 'ecco il codice per entrare in NunMollapp:' },
  signup: {
    subject: (code: string) => `${code} è il tuo codice per iscriverti a NunMollapp`,
    intro: 'ecco il codice per completare l’iscrizione a NunMollapp:',
  },
  delete: {
    subject: (code: string) => `${code} è il codice per eliminare il tuo account NunMollapp`,
    intro: 'hai chiesto di eliminare il tuo account NunMollapp e tutti i suoi dati. Il codice per confermare è:',
  },
} as const

export function sendCodeEmail(c: Context, to: string, kind: keyof typeof TEXT, { code, link }: EmailCode) {
  const t = TEXT[kind]
  return sendEmail({
    to,
    subject: t.subject(code),
    text: [
      'Ciao,',
      '',
      t.intro,
      '',
      `    ${code}`,
      '',
      ...(kind === 'delete' ? [] : ['Oppure apri questo link:', `${siteUrl(c)}/entra/${link}`, '']),
      'Vale 10 minuti e una volta sola. Se non sei stato tu, ignora questa email: senza il codice nessuno può entrare.',
      '',
      'NunMollapp',
    ].join('\n'),
  })
}
