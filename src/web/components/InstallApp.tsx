import { useState, type ReactNode } from 'react'
import { Sheet } from '@/web/components/Sheet'
import { Button } from '@/web/components/ui'
import { IconAddSquare, IconMenuDots, IconShare } from '@/web/components/icons'
import { canPromptInstall, installPlatform, promptInstall } from '@/web/lib/install'
import { t } from '@/web/lib/i18n'

const ICONS: Record<string, ReactNode> = {
  share: <IconShare className="size-4" />,
  add: <IconAddSquare className="size-4" />,
  menu: <IconMenuDots className="size-4" />,
}

// How to add the app to the Home screen on this phone and browser (lib/install.ts), or one button where
// the browser has its own install dialog.
export function InstallSheet({ onClose, fromSettings = false }: { onClose: () => void; fromSettings?: boolean }) {
  const i = t.install
  const platform = installPlatform()
  const [prompt, setPrompt] = useState(canPromptInstall)
  const [done, setDone] = useState(false)

  return (
    <Sheet title={i.title} onClose={onClose}>
      <p>{i.intro}</p>
      {done ? (
        <p className="font-semibold text-neutral-900">{i.installed}</p>
      ) : prompt ? (
        <Button
          className="w-full py-3 text-base"
          onClick={() =>
            void promptInstall().then((ok) => {
              setPrompt(false)
              setDone(ok)
            })
          }
        >
          {i.button}
        </Button>
      ) : (
        <ol className="space-y-2.5">
          {i.steps[platform].map((step, n) => (
            <li key={n} className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-600 text-xs font-bold text-white">{n + 1}</span>
              <span className="pt-0.5 text-neutral-800">
                {ICONS[step.icon] && <span className="mr-1.5 inline-flex translate-y-0.5 text-accent-600">{ICONS[step.icon]}</span>}
                {step.text}
              </span>
            </li>
          ))}
        </ol>
      )}
      {(platform === 'iosSafari' || platform === 'iosOther') && !prompt && <p className="text-xs text-neutral-500">{i.iosLogin}</p>}
      {!fromSettings && <p className="text-xs text-neutral-500">{i.later}</p>}
    </Sheet>
  )
}
