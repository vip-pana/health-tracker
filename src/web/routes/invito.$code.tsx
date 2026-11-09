import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { AuthForm } from '@/web/components/AuthForm'
import { Loading } from '@/web/components/ui'
import { GoogleButton } from '@/web/components/GoogleButton'
import { useGoogleSignUp, useInviteCheck, useSendSignUpCode, useSignUpWithCode } from '@/web/lib/auth'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/invito/$code')({ component: Invite })

// Sign-up from an invite link: a new account with its own data, then the guided setup.
function Invite() {
  const { code } = Route.useParams()
  const navigate = useNavigate()
  const check = useInviteCheck(code)
  const send = useSendSignUpCode()
  const verify = useSignUpWithCode()
  const google = useGoogleSignUp()
  const done = () => navigate({ to: '/benvenuto' })

  if (check.isPending) return <Loading />
  if (!check.data?.valid)
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center space-y-3 bg-white px-5 text-neutral-900">
        <h1>{t.auth.invite.invalidTitle}</h1>
        <p className="text-sm text-neutral-500">{t.auth.invite.invalidText}</p>
        <Link to="/accedi" className="text-sm font-semibold text-accent-700">
          {t.auth.invite.haveAccount}
        </Link>
      </div>
    )
  return (
    <AuthForm
      kicker={t.auth.invite.kicker}
      title={t.auth.invite.title}
      intro={t.auth.invite.intro}
      submitLabel={t.auth.form.sendCode}
      consent
      sendCode={{
        run: (email, next) => send.mutate({ code, email }, { onSuccess: next }),
        pending: send.isPending,
        error: (send.error ?? google.error)?.message,
      }}
      verifyCode={{ run: (email, c) => verify.mutate({ email, code: c }, { onSuccess: done }), pending: verify.isPending, error: verify.error?.message }}
      alt={(ready) => (
        <GoogleButton purpose={{ kind: 'signup', code }} disabled={!ready} onToken={(token) => google.mutate({ ...token, code }, { onSuccess: done })} />
      )}
    />
  )
}
