import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { Modal } from '@/web/components/Modal'
import { markNewsSeen, unseenNews } from '@/web/lib/whats-new'
import { t } from '@/web/lib/i18n'

/*
  The features added since this device last opened the app, once (lib/whats-new.ts): a row each, its
  title and one or two lines; a small button on the right only when the feature needs you to do
  something. A big card over most of the screen (Modal), closed only from its Chiudi. Closing it or following a button both count as seen.
*/
export function WhatsNew() {
  const [news, setNews] = useState(unseenNews)
  if (!news.length) return null
  const close = () => {
    markNewsSeen()
    setNews([])
  }
  return (
    <Modal title={t.whatsNew.title} onClose={close}>
      <ul className="space-y-3">
        {news.map(({ id, to }) => {
          const item: { title: string; body: string; action?: string } = t.whatsNew.items[id]
          return (
            <li key={id} className="flex items-center gap-3 rounded-2xl bg-neutral-100/70 p-4">
              <span className="w-1 self-stretch rounded-full bg-accent-600" aria-hidden />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-lg leading-tight font-semibold text-neutral-900">{item.title}</p>
                <p className="text-[15px] leading-snug text-neutral-600">{item.body}</p>
              </div>
              {to && item.action && (
                <Link
                  to={to}
                  onClick={close}
                  className="hit shrink-0 rounded-full bg-accent-600 px-3.5 py-2 text-[11px] font-bold tracking-wide text-white uppercase transition active:scale-[0.98]"
                >
                  {item.action}
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}
