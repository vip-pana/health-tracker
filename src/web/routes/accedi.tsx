import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { AuthForm } from '@/web/components/AuthForm'
import { Loading } from '@/web/components/ui'
import { GoogleButton } from '@/web/components/GoogleButton'
import { useAuthStatus, useGoogleLogin, useLoginWithCode, useSendLoginCode, useSetup } from '@/web/lib/auth'
import { t } from '@/web/lib/i18n'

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
        kicker={t.auth.setup.kicker}
        title={t.auth.setup.title}
        intro={t.auth.setup.intro}
        submitLabel={t.auth.setup.submit}
        consent
        direct
        sendCode={{ run: (email) => setup.mutate(email, { onSuccess: done }), pending: setup.isPending, error: setup.error?.message }}
      />
    )
  return (
    <AuthForm
      kicker={t.auth.login.kicker}
      title={t.auth.login.title}
      intro={t.auth.login.intro}
      submitLabel={t.auth.form.sendCode}
      sendCode={{
        run: (email, next) => send.mutate(email, { onSuccess: next }),
        pending: send.isPending,
        error: (send.error ?? google.error)?.message ?? (status.error ? t.auth.login.unreachable : null),
      }}
      verifyCode={{ run: (email, code) => verify.mutate({ email, code }, { onSuccess: done }), pending: verify.isPending, error: verify.error?.message }}
      alt={() => <GoogleButton purpose={{ kind: 'login' }} onToken={(token) => google.mutate(token, { onSuccess: done })} />}
      footer={<p className="text-center text-xs text-neutral-500">{t.auth.login.noAccount}</p>}
    />
  )
}
