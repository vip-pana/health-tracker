import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { AuthForm } from '@/web/components/AuthForm'
import { Loading } from '@/web/components/ui'
import { GoogleButton } from '@/web/components/GoogleButton'
import { useAuthStatus, useGoogleLogin, useLoginWithCode, useSendLoginCode, useSetup } from '@/web/lib/auth'

export const Route = createFileRoute('/accedi')({ component: SignIn })

// Sign-in by email code or Google; while the server has no account yet, the owner's first account instead.
function SignIn() {
  const navigate = useNavigate()
  const status = useAuthStatus()
  const send = useSendLoginCode()
  const verify = useLoginWithCode()
  const setup = useSetup()
  const google = useGoogleLogin()
  const done = () => navigate({ to: '/' })

  if (status.isPending) return <Loading />
  if (status.data?.needsSetup)
    return (
      <AuthForm
        kicker="Primo accesso"
        title="Crea il tuo account"
        intro="È l’account principale: tiene tutti i dati già salvati e può invitare altre persone. Poi entrerai con un codice mandato a questa email."
        submitLabel="Crea account"
        consent
        direct
        sendCode={{ run: (email) => setup.mutate(email, { onSuccess: done }), pending: setup.isPending, error: setup.error?.message }}
      />
    )
  return (
    <AuthForm
      kicker="Bentornato"
      title="Accedi"
      intro="Ti mandiamo un codice via email: niente password da ricordare."
      submitLabel="Mandami il codice"
      sendCode={{
        run: (email, next) => send.mutate(email, { onSuccess: next }),
        pending: send.isPending,
        error: (send.error ?? google.error)?.message ?? (status.error ? 'Server non raggiungibile: controlla la connessione' : null),
      }}
      verifyCode={{ run: (email, code) => verify.mutate({ email, code }, { onSuccess: done }), pending: verify.isPending, error: verify.error?.message }}
      alt={() => <GoogleButton purpose={{ kind: 'login' }} onToken={(t) => google.mutate(t, { onSuccess: done })} />}
      footer={<p className="text-center text-xs text-neutral-500">Non hai un account? Chiedi un invito a chi ti ha fatto conoscere l’app.</p>}
    />
  )
}
