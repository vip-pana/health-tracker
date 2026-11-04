import { Link, createFileRoute } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { Loading } from '@/web/components/ui'
import { useConfirmEmail } from '@/web/lib/auth'
import { sessionToken } from '@/web/lib/session'

export const Route = createFileRoute('/verifica/$token')({ component: Verify })

// The link from the confirmation email: confirms the address, signed in or not.
function Verify() {
  const { token } = Route.useParams()
  const confirm = useConfirmEmail()
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    confirm.mutate(token)
  }, [confirm, token])
  if (confirm.isPending || confirm.isIdle) return <Loading />
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center space-y-3 bg-white px-5 text-neutral-900">
      <h1>{confirm.isSuccess ? 'Email confermata' : 'Link non valido'}</h1>
      <p className="text-sm text-neutral-500">
        {confirm.isSuccess
          ? 'Grazie: se un giorno dimentichi la password, potrai recuperarla con questa email.'
          : 'Il link è già stato usato o è scaduto (vale 24 ore). Puoi chiederne uno nuovo da Impostazioni → Account.'}
      </p>
      <Link to={sessionToken() ? '/' : '/accedi'} className="text-sm font-semibold text-accent-700">
        {sessionToken() ? 'Vai all’app →' : 'Accedi →'}
      </Link>
    </div>
  )
}
