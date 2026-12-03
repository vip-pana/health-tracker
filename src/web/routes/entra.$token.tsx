import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { Loading } from '@/web/components/ui'
import { useSignInWithLink } from '@/web/lib/auth'
import { t } from '@/web/lib/i18n'

export const Route = createFileRoute('/entra/$token')({ component: EmailLink })

// The link in the sign-in / sign-up email: one tap from a computer (or Safari) and you are in.
function EmailLink() {
  const { token } = Route.useParams()
  const navigate = useNavigate()
  const signIn = useSignInWithLink()
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    signIn.mutate(token, { onSuccess: () => navigate({ to: '/' }) })
  }, [signIn, token, navigate])
  if (!signIn.isError) return <Loading />
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center space-y-3 bg-white auth-glow px-5 text-neutral-900">
      <h1>{t.auth.link.invalidTitle}</h1>
      <p className="text-sm text-neutral-500">{signIn.error.message}</p>
      <Link to="/accedi" className="text-sm font-semibold text-accent-700">
        {t.auth.link.newCode}
      </Link>
    </div>
  )
}
