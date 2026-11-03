import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { AuthForm } from '@/web/components/AuthForm'
import { Loading } from '@/web/components/ui'
import { GoogleButton } from '@/web/components/GoogleButton'
import { useGoogleSignUp, useInviteCheck, useSignUp } from '@/web/lib/auth'

export const Route = createFileRoute('/invito/$code')({ component: Invite })

// Sign-up from an invite link: a new account with its own data, then the guided setup.
function Invite() {
  const { code } = Route.useParams()
  const navigate = useNavigate()
  const check = useInviteCheck(code)
  const signUp = useSignUp()
  const google = useGoogleSignUp()
  const done = () => navigate({ to: '/benvenuto' })

  if (check.isPending) return <Loading />
  if (!check.data?.valid)
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center space-y-3 bg-white px-5 text-neutral-900">
        <h1>Invito non valido</h1>
        <p className="text-sm text-neutral-500">È già stato usato o è scaduto (vale 14 giorni). Chiedine uno nuovo.</p>
        <Link to="/accedi" className="text-sm font-semibold text-accent-700">
          Hai già un account? Accedi →
        </Link>
      </div>
    )
  return (
    <AuthForm
      kicker="Sei stato invitato"
      title="Crea il tuo account"
      intro="I tuoi dati restano tuoi: nessun altro li vede."
      submitLabel="Crea account"
      newPassword
      consent
      pending={signUp.isPending || google.isPending}
      error={(signUp.error ?? google.error)?.message}
      onSubmit={(v) => signUp.mutate({ ...v, code }, { onSuccess: done })}
      alt={(ready) => <GoogleButton purpose={{ kind: 'signup', code }} disabled={!ready} onToken={(t) => google.mutate({ ...t, code }, { onSuccess: done })} />}
    />
  )
}
