import { useState } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { FEEDBACK_MAX, FEEDBACK_TYPES, type FeedbackType } from '@/shared/feedback'
import { useSendFeedback } from '@/web/lib/feedback'
import { t } from '@/web/lib/i18n'
import { Sheet } from './Sheet'
import { Button, Segmented, TextArea } from './ui'

const f = t.shell.settings.feedback

/** "Segnala al team": a problem, an idea or something the user does not like, in their words. Version and phone are added by the server. */
export function FeedbackSheet({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState<FeedbackType>('problema')
  const [text, setText] = useState('')
  const send = useSendFeedback()
  const page = useRouterState({ select: (s) => s.location.pathname })
  return (
    <Sheet title={f.title} onClose={onClose}>
      {send.isSuccess ? (
        <p className="text-[15px] font-semibold text-accent-700">✓ {f.sent}</p>
      ) : (
        <div className="space-y-3">
          <Segmented value={type} onChange={setType} options={FEEDBACK_TYPES.map((v) => ({ value: v, label: f.types[v] }))} />
          <TextArea rows={5} autoFocus maxLength={FEEDBACK_MAX} placeholder={f.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="text-xs text-neutral-500">{f.hint}</p>
          {send.error && <p className="text-sm text-red-600">{send.error.message}</p>}
          <Button className="w-full" disabled={text.trim().length < 3 || send.isPending} onClick={() => send.mutate({ type, text: text.trim(), page })}>
            {send.isPending ? '…' : f.send}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
