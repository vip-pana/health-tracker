import { Link, createFileRoute } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Button, Field, Input, Kicker } from '@/web/components/ui'
import { useForgotPassword } from '@/web/lib/auth'

export const Route = createFileRoute('/accedi_/recupero')({ component: Forgot })

// "Password dimenticata?": the server answers the same whether the address exists or not.
function Forgot() {
  const [email, setEmail] = useState('')
  const forgot = useForgotPassword()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (email.trim()) forgot.mutate(email.trim())
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-white px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-neutral-900">
      <p className="font-display text-2xl font-extrabold text-accent-600 uppercase">NunMollapp</p>
      <div className="flex flex-1 flex-col justify-center space-y-5">
        <div className="space-y-2">
          <Kicker>Password dimenticata</Kicker>
          <h1>Recupera l’accesso</h1>
        </div>
        {forgot.isSuccess ? (
          <p className="text-sm text-neutral-700">
            Se <b>{email.trim()}</b> è registrata, ti abbiamo mandato un link per scegliere una nuova password. Vale 30 minuti: controlla anche la posta
            indesiderata.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            <p className="text-sm text-neutral-500">Scrivi l’email del tuo account: ti mandiamo un link per scegliere una nuova password.</p>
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
            {forgot.error && <p className="text-sm text-red-600">{forgot.error.message}</p>}
            <Button type="submit" disabled={forgot.isPending} className="w-full">
              {forgot.isPending ? '…' : 'Mandami il link'}
            </Button>
          </form>
        )}
        <Link to="/accedi" className="text-center text-sm font-semibold text-accent-700">
          Torna all’accesso
        </Link>
      </div>
    </div>
  )
}
