import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { AuthForm } from '@/web/components/AuthForm'
import { Loading } from '@/web/components/ui'
import { GoogleButton } from '@/web/components/GoogleButton'
import { useAuthStatus, useGoogleLogin, useLogin, useSetup } from '@/web/lib/auth'

export const Route = createFileRoute('/accedi')({ component: SignIn })

// Login; while the server has no account yet, the owner's first account instead (it keeps the existing data).
function SignIn() {
  const navigate = useNavigate()
  const status = useAuthStatus()
  const login = useLogin()
  const setup = useSetup()
  const google = useGoogleLogin()
  const done = () => navigate({ to: '/' })

  if (status.isPending) return <Loading />
  if (status.data?.needsSetup)
    return (
      <AuthForm
        kicker="Primo accesso"
        title="Crea il tuo account"
        intro="È l’account principale: tiene tutti i dati già salvati e può invitare altre persone."
        submitLabel="Crea account"
        newPassword
        consent
        pending={setup.isPending}
        error={setup.error?.message}
        onSubmit={(v) => setup.mutate(v, { onSuccess: done })}
      />
    )
  return (
    <AuthForm
      kicker="Bentornato"
      title="Accedi"
      submitLabel="Accedi"
      pending={login.isPending || google.isPending}
      error={(login.error ?? google.error)?.message ?? (status.error ? 'Server non raggiungibile: controlla la connessione' : null)}
      onSubmit={(v) => login.mutate(v, { onSuccess: done })}
      alt={() => <GoogleButton purpose={{ kind: 'login' }} onToken={(t) => google.mutate(t, { onSuccess: done })} />}
      footer={
        <div className="space-y-3 text-center">
          <Link to="/accedi/recupero" className="block text-sm font-semibold text-accent-700">
            Password dimenticata?
          </Link>
          <p className="text-xs text-neutral-500">Non hai un account? Chiedi un invito a chi ti ha fatto conoscere l’app.</p>
        </div>
      }
    />
  )
}
