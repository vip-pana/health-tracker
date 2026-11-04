import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Button, Field, Kicker, Loading, PasswordInput } from '@/web/components/ui'
import { useResetCheck, useResetPassword } from '@/web/lib/auth'

export const Route = createFileRoute('/reimposta/$token')({ component: Reset })

// The link from the "Password dimenticata" email: a new password, then straight into the app.
function Reset() {
  const { token } = Route.useParams()
  const navigate = useNavigate()
  const check = useResetCheck(token)
  const reset = useResetPassword()
  const [password, setPassword] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    reset.mutate({ token, password }, { onSuccess: () => navigate({ to: '/' }) })
  }
  if (check.isPending) return <Loading />
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-white px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-neutral-900">
      <p className="font-display text-2xl font-extrabold text-accent-600 uppercase">NunMollapp</p>
      <div className="flex flex-1 flex-col justify-center space-y-5">
        {!check.data?.valid ? (
          <>
            <h1>Link scaduto</h1>
            <p className="text-sm text-neutral-500">Questo link è già stato usato o è scaduto (vale 30 minuti). Chiedine uno nuovo.</p>
            <Link to="/accedi/recupero" className="text-sm font-semibold text-accent-700">
              Mandami un nuovo link →
            </Link>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            <div className="space-y-2">
              <Kicker>Nuova password</Kicker>
              <h1>Scegli una nuova password</h1>
              <p className="text-sm text-neutral-500">Dopo, gli altri dispositivi verranno disconnessi.</p>
            </div>
            <Field label="Nuova password" hint="almeno 8 caratteri">
              <PasswordInput autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            {reset.error && <p className="text-sm text-red-600">{reset.error.message}</p>}
            <Button type="submit" disabled={reset.isPending || password.length < 8} className="w-full">
              {reset.isPending ? '…' : 'Salva ed entra'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
