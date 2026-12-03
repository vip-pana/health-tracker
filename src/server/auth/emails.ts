import type { Context } from 'hono'
import { sendEmail } from '../email'
import { locale } from '../i18n'
import { intlTag, type Locale } from '../../shared/i18n'
import type { EmailCode } from './accounts'

/*
  The emails the app sends: plain text, no tracking, in the language of the request that asked for
  them (locale(), from the app's Accept-Language). Each carries the 6-digit code (typed in the app: on
  an iPhone the Home-screen app cannot receive a link) and, to sign in or up, a link for one tap from a
  computer. Links point at PUBLIC_URL (https://nunmollapp.com) or the address the request came to.
*/
const siteUrl = (c: Context) => {
  const fixed = process.env.PUBLIC_URL?.replace(/\/$/, '')
  if (fixed) return fixed
  const url = new URL(c.req.url)
  return `${c.req.header('x-forwarded-proto') ?? url.protocol.replace(':', '')}://${c.req.header('host') ?? url.host}`
}

type Kind = 'login' | 'signup' | 'delete' | 'email_change'

const TEXT: Record<Locale, Record<Kind, { subject: (code: string) => string; intro: string }> & { hello: string; link: string; outro: string }> = {
  it: {
    login: { subject: (code) => `${code} è il tuo codice per entrare in NunMollapp`, intro: 'ecco il codice per entrare in NunMollapp:' },
    signup: { subject: (code) => `${code} è il tuo codice per iscriverti a NunMollapp`, intro: 'ecco il codice per completare l’iscrizione a NunMollapp:' },
    delete: {
      subject: (code) => `${code} è il codice per eliminare il tuo account NunMollapp`,
      intro: 'hai chiesto di eliminare il tuo account NunMollapp e tutti i suoi dati. Il codice per confermare è:',
    },
    email_change: {
      subject: (code) => `${code} è il codice per usare questa email su NunMollapp`,
      intro: 'hai chiesto di usare questa email per il tuo account NunMollapp. Il codice per confermare è:',
    },
    hello: 'Ciao,',
    link: 'Oppure apri questo link:',
    outro: 'Vale 10 minuti e una volta sola. Se non sei stato tu, ignora questa email: senza il codice nessuno può entrare.',
  },
  en: {
    login: { subject: (code) => `${code} is your code to sign in to NunMollapp`, intro: 'here is your code to sign in to NunMollapp:' },
    signup: { subject: (code) => `${code} is your code to sign up for NunMollapp`, intro: 'here is your code to finish signing up for NunMollapp:' },
    delete: {
      subject: (code) => `${code} is the code to delete your NunMollapp account`,
      intro: 'you asked to delete your NunMollapp account and all its data. The code to confirm is:',
    },
    email_change: {
      subject: (code) => `${code} is the code to use this email on NunMollapp`,
      intro: 'you asked to use this email for your NunMollapp account. The code to confirm is:',
    },
    hello: 'Hi,',
    link: 'Or open this link:',
    outro: 'It is valid for 10 minutes and works only once. If this was not you, ignore this email: without the code nobody can get in.',
  },
}

export function sendCodeEmail(c: Context, to: string, kind: Kind, { code, link }: EmailCode) {
  const t = TEXT[locale()]
  return sendEmail({
    to,
    subject: t[kind].subject(code),
    text: [
      t.hello,
      '',
      t[kind].intro,
      '',
      `    ${code}`,
      '',
      // No link where the code is typed in an open session (deleting, a new email).
      ...(kind === 'delete' || kind === 'email_change' ? [] : [t.link, `${siteUrl(c)}/entra/${link}`, '']),
      t.outro,
      '',
      'NunMollapp',
    ].join('\n'),
  })
}

const CHANGED: Record<Locale, { subject: string; text: (to: string) => string[] }> = {
  it: {
    subject: 'L’email del tuo account NunMollapp è cambiata',
    text: (to) => [
      'Ciao,',
      '',
      `da adesso il tuo account NunMollapp usa l’email ${to}: i codici per entrare arriveranno lì, non più qui.`,
      '',
      'Se non sei stato tu, scrivici subito a privacy@nunmollapp.com rispondendo da questo indirizzo.',
      '',
      'NunMollapp',
    ],
  },
  en: {
    subject: 'Your NunMollapp account’s email has changed',
    text: (to) => [
      'Hi,',
      '',
      `from now on your NunMollapp account uses ${to}: sign-in codes will go there, no longer here.`,
      '',
      'If this was not you, write to privacy@nunmollapp.com right away, from this address.',
      '',
      'NunMollapp',
    ],
  },
}

/** To the old address once the email has changed: what happened and who to write to if it was not you. */
export function sendEmailChangedNotice(from: string, to: string) {
  const t = CHANGED[locale()]
  return sendEmail({ to: from, subject: t.subject, text: t.text(to).join('\n') })
}

export type SignInMethod = 'email' | 'google'

const SIGNED_IN: Record<Locale, { subject: string; unknown: string; via: Record<SignInMethod, string>; text: (what: string[]) => string[] }> = {
  it: {
    subject: 'Nuovo accesso al tuo account NunMollapp',
    unknown: 'Dispositivo sconosciuto',
    via: { email: 'con il codice via email', google: 'con Google' },
    text: (what) => [
      'Ciao,',
      '',
      'qualcuno è appena entrato nel tuo account NunMollapp:',
      '',
      ...what.map((line) => `    ${line}`),
      '',
      'Se sei stato tu, non devi fare niente.',
      '',
      'Se non sei stato tu: apri l’app, vai in Impostazioni → Account → Dispositivi ed esci da quel dispositivo. Poi metti in sicurezza la tua email (o il tuo account Google) e scrivici a privacy@nunmollapp.com.',
      '',
      'NunMollapp',
    ],
  },
  en: {
    subject: 'New sign-in to your NunMollapp account',
    unknown: 'Unknown device',
    via: { email: 'with the emailed code', google: 'with Google' },
    text: (what) => [
      'Hi,',
      '',
      'someone just signed in to your NunMollapp account:',
      '',
      ...what.map((line) => `    ${line}`),
      '',
      'If this was you, there is nothing to do.',
      '',
      'If it was not: open the app, go to Settings → Account → Devices and sign that device out. Then secure your email (or your Google account) and write to privacy@nunmollapp.com.',
      '',
      'NunMollapp',
    ],
  },
}

/** To the account at every new sign-in (not at sign-up): which device, when, how. */
export function sendNewSignInNotice(to: string, device: string | null, method: SignInMethod) {
  const lang = locale()
  const t = SIGNED_IN[lang]
  const when = new Date().toLocaleString(intlTag(lang), { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Rome' })
  return sendEmail({ to, subject: t.subject, text: t.text([device ?? t.unknown, when, t.via[method]]).join('\n') })
}
