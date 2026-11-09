import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { Sheet } from '@/web/components/Sheet'
import { markNewsSeen, unseenNews } from '@/web/lib/whats-new'
import { t } from '@/web/lib/i18n'

// The features added since this device last opened the app, once (lib/whats-new.ts). Closing it or
// following its button both count as seen.
export function WhatsNew() {
  const [news, setNews] = useState(unseenNews)
  if (!news.length) return null
  const close = () => {
    markNewsSeen()
    setNews([])
  }
  return (
    <Sheet title={t.whatsNew.title} onClose={close}>
      {news.map(({ id, to }) => {
        const item = t.whatsNew.items[id]
        return (
          <div key={id} className="space-y-3">
            <h3 className="text-base font-bold text-neutral-900">{item.title}</h3>
            <p>{item.body}</p>
            <Link
              to={to}
              onClick={close}
              className="block rounded-full bg-accent-600 px-5 py-3 text-center text-sm font-bold tracking-wide text-white uppercase transition active:scale-[0.98] active:bg-accent-500"
            >
              {item.action}
            </Link>
          </div>
        )
      })}
    </Sheet>
  )
}
