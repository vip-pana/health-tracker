import { useState, type FormEvent, type ReactNode } from 'react'
import { CodeInput } from '@/web/components/CodeInput'
import { ConsentBoxes } from '@/web/components/ConsentBoxes'
import { Button, Field, Input, Kicker } from '@/web/components/ui'
import { t } from '@/web/lib/i18n'

/*
  Sign-in and sign-up by email, in two steps: the email (plus the two GDPR boxes for a new account),
  then the 6-digit code that arrives by email. The same email carries a link too, but the code is what
  works everywhere: on an iPhone the app on the Home screen cannot receive a link opened from Mail.
  `direct` (the owner's first account, from the tailnet) skips the code.
*/
// name@domain.tld, the shape the server's check (zod's email) accepts; the rest is up to the server.
export const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i.test(v)

export function AuthForm({
  kicker,
  title,
  intro,
  submitLabel,
  consent,
  direct,
  sendCode,
  verifyCode,
  alt,
  footer,
}: {
  kicker: string
  title: string
  intro?: ReactNode
  submitLabel: string
  // New accounts: the two GDPR boxes (health data, 18+) must be ticked before anything is sent.
  consent?: boolean
  direct?: boolean
  sendCode: { run: (email: string, done: () => void) => void; pending: boolean; error?: string | null }
  verifyCode?: { run: (email: string, code: string) => void; pending: boolean; error?: string | null }
  // Another way in under the form (Continue with Google); `ready` = the consent boxes, when asked, are ticked.
  alt?: (ready: boolean) => ReactNode
  footer?: ReactNode
}) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [agreed, setAgreed] = useState(!consent)
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [resent, setResent] = useState(false)
  // Shown once the user tried to send it; cleared as they type.
  const [badEmail, setBadEmail] = useState(false)

  const send = (e?: FormEvent) => {
    e?.preventDefault()
    if (!agreed) return
    // The server checks the address too, but its refusal is only a 400: say what is wrong, under the field.
    if (!looksLikeEmail(email.trim())) return setBadEmail(true)
    sendCode.run(email.trim(), () => !direct && setStep('code'))
  }
  const verify = (e: FormEvent) => {
    e.preventDefault()
    if (code.length === 6) verifyCode?.run(email.trim(), code)
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-white auth-glow px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-neutral-900">
      {step === 'email' ? (
        <form onSubmit={send} noValidate className="flex flex-1 flex-col justify-center space-y-5">
          <p className="pb-4 text-center font-display text-6xl leading-none font-extrabold text-accent-600 uppercase">NunMollapp</p>
          {/* The form on a glass card over the area's halo (the glass touches of the app's chrome). */}
          <div className="space-y-5 rounded-3xl p-5 glass-sheet">
            <div className="space-y-2">
              <Kicker>{kicker}</Kicker>
              <h1>{title}</h1>
              {intro && <p className="text-sm text-neutral-500">{intro}</p>}
            </div>
            <Field label={t.auth.form.email}>
              <Input
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setBadEmail(false)
                }}
                aria-invalid={badEmail}
                aria-describedby={badEmail ? 'email-error' : undefined}
                required
              />
            </Field>
            {badEmail && (
              <p id="email-error" role="alert" className="-mt-3 text-sm text-red-600">
                {email.trim() ? t.auth.form.badEmail : t.auth.form.noEmail}
              </p>
            )}
            {consent && <ConsentBoxes onChange={setAgreed} />}
            {sendCode.error && <p className="text-sm text-red-600">{sendCode.error}</p>}
            <Button type="submit" disabled={sendCode.pending || !agreed} className="w-full">
              {sendCode.pending ? '…' : submitLabel}
            </Button>
            {alt && (
              <>
                <p className="text-center text-xs tracking-wider text-neutral-400 uppercase">{t.auth.form.or}</p>
                {alt(agreed)}
              </>
            )}
          </div>
          {footer}
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-1 flex-col justify-center space-y-5">
          <p className="pb-4 text-center font-display text-6xl leading-none font-extrabold text-accent-600 uppercase">NunMollapp</p>
          <div className="space-y-5 rounded-3xl p-5 glass-sheet">
            <div className="space-y-2">
              <Kicker>{t.auth.form.checkEmail}</Kicker>
              <h1>{t.auth.form.enterCode}</h1>
              <p className="text-sm text-neutral-500">
                {t.auth.form.codeSent[0]}
                <b className="text-neutral-700">{email.trim()}</b>
                {t.auth.form.codeSent[1]}
              </p>
            </div>
            <CodeInput value={code} onChange={setCode} label={t.auth.form.code} invalid={!!verifyCode?.error} />
            {verifyCode?.error && <p className="text-sm text-red-600">{verifyCode.error}</p>}
            <Button type="submit" disabled={verifyCode?.pending || code.length < 6} className="w-full">
              {verifyCode?.pending ? '…' : t.auth.form.enter}
            </Button>
            <div className="flex justify-between text-sm font-semibold text-accent-700">
              <button
                type="button"
                onClick={() => {
                  setCode('')
                  setStep('email')
                }}
              >
                {t.auth.form.changeEmail}
              </button>
              <button
                type="button"
                disabled={sendCode.pending}
                onClick={() => {
                  setResent(true)
                  send()
                }}
              >
                {resent && !sendCode.pending ? t.auth.form.resent : t.auth.form.resend}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  )
}
