import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { Loading } from '@/web/components/ui'
import { useGoogleLink, useGoogleLogin, useGoogleSignUp } from '@/web/lib/auth'
import { finishGoogle, forgetGoogle } from '@/web/lib/google'
import { t } from '@/web/lib/i18n'
import { sessionToken } from '@/web/lib/session'

export const Route = createFileRoute('/accedi_/google')({ component: GoogleReturn })

// Back from Google (web flow): finish what the button started — sign in, sign up with the invite, or link.
function GoogleReturn() {
  const navigate = useNavigate()
  const login = useGoogleLogin()
  const signUp = useGoogleSignUp()
  const { link } = useGoogleLink()
  const [result] = useState(() => finishGoogle(location.hash))
  const started = useRef(false)

  useEffect(() => {
    if (started.current || 'error' in result) return
    started.current = true
    forgetGoogle()
    history.replaceState(null, '', location.pathname)
    const token = { idToken: result.idToken, nonce: result.nonce }
    const { purpose } = result
    if (purpose.kind === 'signup') signUp.mutate({ ...token, code: purpose.code }, { onSuccess: () => navigate({ to: '/benvenuto' }) })
    else if (purpose.kind === 'link' && sessionToken()) link.mutate(token, { onSuccess: () => navigate({ to: '/impostazioni' }) })
    else login.mutate(token, { onSuccess: () => navigate({ to: '/' }) })
  }, [result, login, signUp, link, navigate])

  const error = 'error' in result ? result.error : (login.error ?? signUp.error ?? link.error)?.message
  if (!error) return <Loading />
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center space-y-3 bg-white px-5 text-neutral-900">
      <h1>{t.auth.google.failedTitle}</h1>
      <p className="text-sm text-neutral-500">{error}</p>
      <Link to={sessionToken() ? '/impostazioni' : '/accedi'} className="text-sm font-semibold text-accent-700">
        {t.auth.google.goBack}
      </Link>
    </div>
  )
}
