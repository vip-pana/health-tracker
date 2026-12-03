import { useCallback, useState, type ReactNode } from 'react'
import { Button, Kicker, Loading } from '@/web/components/ui'
import { ConsentBoxes } from '@/web/components/ConsentBoxes'
import { useGiveConsent, useMe } from '@/web/lib/auth'
import { t } from '@/web/lib/i18n'

/*
  Before anything else, the consent for health data (GDPR art. 9.2.a): accounts made before it was
  asked, or when the privacy notice changed (PRIVACY_VERSION on the server). Nothing else of the app
  is shown, and no data is loaded, until it is given.
*/
export function ConsentGate({ children }: { children: ReactNode }) {
  const me = useMe()
  const give = useGiveConsent()
  const [ok, setOk] = useState(false)
  const onChange = useCallback((v: boolean) => setOk(v), [])
  if (me.isPending) return <Loading />
  if (!me.data?.needsConsent) return <>{children}</>
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center bg-white auth-glow px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-neutral-900">
      <div className="space-y-5 rounded-3xl p-5 glass-sheet">
        <div className="space-y-2">
          <Kicker>{t.auth.consent.kicker}</Kicker>
          <h1>{t.auth.consent.title}</h1>
          <p className="text-sm text-neutral-500">{t.auth.consent.intro}</p>
        </div>
        <ConsentBoxes onChange={onChange} />
        {give.error && <p className="text-sm text-red-600">{give.error.message}</p>}
        <Button type="button" disabled={!ok || give.isPending} onClick={() => give.mutate()} className="w-full">
          {give.isPending ? '…' : t.auth.consent.continue}
        </Button>
      </div>
    </div>
  )
}
