import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useChatAction, useCoachStatus } from '@/web/lib/coach'
import { t } from '@/web/lib/i18n'
import { Sheet } from './Sheet'
import { Button, TextArea } from './ui'

const w = t.training.askProgram

/*
  Programs come only from the coach (since 2026-11-30 there is no "new program" by hand). This sheet
  asks for one with an optional wish ("3 giorni, solo casa"), the same as "Nuova scheda" in the chat's
  "+", then opens the chat, where the card follows the draft until it is ready to approve.
*/
export function AskProgramSheet({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const status = useCoachStatus()
  const act = useChatAction()
  const [wish, setWish] = useState('')
  const enabled = !!status.data?.enabled
  const ready = enabled && !!status.data?.hasTargets
  const ask = () => act.mutate({ action: 'scheda', request: wish.trim() || null }, { onSuccess: () => void navigate({ to: '/coach/chat' }) })
  return (
    <Sheet title={w.title} onClose={onClose}>
      <p>{w.intro}</p>
      <label className="block space-y-1">
        <span className="block text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">{w.wish}</span>
        <TextArea value={wish} placeholder={w.wishPlaceholder} maxLength={1000} onChange={(e) => setWish(e.target.value)} />
      </label>
      {status.data && !enabled && <p className="text-xs text-amber-600">{t.coach.chat.disabled}</p>}
      {status.data && enabled && !ready && (
        <p className="text-xs text-amber-600">
          {t.coach.chat.needProfileBefore}{' '}
          <Link to="/profilo" className="font-semibold underline">
            {t.coach.chat.needProfileLink}
          </Link>{' '}
          {t.coach.chat.needProfileAfter}
        </p>
      )}
      {act.error && <p className="text-sm text-red-600">{act.error.message}</p>}
      <Button className="w-full" disabled={!ready || act.isPending} onClick={ask}>
        {w.ask}
      </Button>
      <p className="text-xs text-neutral-500">{w.after}</p>
    </Sheet>
  )
}
