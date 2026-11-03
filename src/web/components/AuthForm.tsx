import { useState, type FormEvent, type ReactNode } from 'react'
import { ConsentBoxes } from '@/web/components/ConsentBoxes'
import { Button, Field, Input, Kicker } from '@/web/components/ui'

/*
  The screen shared by login, first account and sign-up from an invite: app name, a line of context,
  email + password. Full screen, no bars (the root layout shows it alone while signed out).
*/
export function AuthForm({
  kicker,
  title,
  intro,
  submitLabel,
  newPassword,
  consent,
  alt,
  pending,
  error,
  onSubmit,
  footer,
}: {
  kicker: string
  title: string
  intro?: ReactNode
  submitLabel: string
  // Sign-up and setup: ask for a new password (8+ characters) and let the phone suggest one.
  newPassword?: boolean
  // New accounts: the two GDPR boxes (health data, 18+) must be ticked; they go along with the submit.
  consent?: boolean
  // Another way in under the form (Continua con Google); `ready` = the consent boxes, when asked, are ticked.
  alt?: (ready: boolean) => ReactNode
  pending: boolean
  error?: string | null
  onSubmit: (v: { email: string; password: string; consent: true; adult: true }) => void
  footer?: ReactNode
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [agreed, setAgreed] = useState(!consent)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (email.trim() && password && agreed) onSubmit({ email: email.trim(), password, consent: true, adult: true })
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-white px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-neutral-900">
      <p className="font-display text-2xl font-extrabold text-accent-600 uppercase">NunMollapp</p>
      <form onSubmit={submit} className="flex flex-1 flex-col justify-center space-y-5">
        <div className="space-y-2">
          <Kicker>{kicker}</Kicker>
          <h1>{title}</h1>
          {intro && <p className="text-sm text-neutral-500">{intro}</p>}
        </div>
        <Field label="Email">
          <Input
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>
        <Field label="Password" hint={newPassword ? 'almeno 8 caratteri' : undefined}>
          <Input
            type="password"
            autoComplete={newPassword ? 'new-password' : 'current-password'}
            minLength={newPassword ? 8 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        {consent && <ConsentBoxes onChange={setAgreed} />}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" disabled={pending || !agreed} className="w-full">
          {pending ? '…' : submitLabel}
        </Button>
        {alt && (
          <>
            <p className="text-center text-xs tracking-wider text-neutral-400 uppercase">oppure</p>
            {alt(agreed)}
          </>
        )}
        {footer}
      </form>
    </div>
  )
}
