import type { ReactNode } from 'react'

// Small stroke icons (24×24 grid), drawn in currentColor.
function Svg({ children, className = 'size-5' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {children}
    </svg>
  )
}

type P = { className?: string }

export const IconToday = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none" />
  </Svg>
)

export const IconPlan = (p: P) => (
  <Svg {...p}>
    <rect x="5" y="4" width="14" height="17" rx="2" />
    <path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3" />
  </Svg>
)

export const IconChart = (p: P) => (
  <Svg {...p}>
    <path d="M4 20h16M7 16v-4M12 16V7M17 16v-7" />
  </Svg>
)

export const IconList = (p: P) => (
  <Svg {...p}>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4.5" cy="6" r="1" fill="currentColor" />
    <circle cx="4.5" cy="12" r="1" fill="currentColor" />
    <circle cx="4.5" cy="18" r="1" fill="currentColor" />
  </Svg>
)

export const IconTrend = (p: P) => (
  <Svg {...p}>
    <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />
  </Svg>
)

export const IconDumbbell = (p: P) => (
  <Svg {...p}>
    <path d="M7 7v10M4 9.5v5M17 7v10M20 9.5v5M7 12h10" />
  </Svg>
)

export const IconMeal = (p: P) => (
  <Svg {...p}>
    <path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M7 3v4M17 21V3c-2 1.5-3 4-3 7 0 1.7 1.3 3 3 3" />
  </Svg>
)

export const IconSparkle = (p: P) => (
  <Svg {...p}>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
  </Svg>
)

export const IconUser = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
  </Svg>
)

export const IconRuler = (p: P) => (
  <Svg {...p}>
    <path d="M3 17 17 3l4 4L7 21z" />
    <path d="M7 13l2 2M10 10l2 2M13 7l2 2" />
  </Svg>
)

export const IconTarget = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
  </Svg>
)

export const IconChat = (p: P) => (
  <Svg {...p}>
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5z" />
    <path d="M8.5 8.5h7M8.5 11.5h4.5" />
  </Svg>
)

export const IconArrowUp = (p: P) => (
  <Svg {...p}>
    <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
  </Svg>
)

export const IconMic = (p: P) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </Svg>
)

export const IconStop = (p: P) => (
  <Svg {...p}>
    <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
  </Svg>
)

export const IconPlus = (p: P) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)

export const IconBack = (p: P) => (
  <Svg {...p}>
    <path d="M15 5 8 12l7 7" />
  </Svg>
)

export const IconHistory = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4h4" />
    <path d="M12 8v4.5l3 2" />
  </Svg>
)

export const IconCompose = (p: P) => (
  <Svg {...p}>
    <path d="M12 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V12" />
    <path d="M18.5 3.5a2.1 2.1 0 0 1 3 3L13 15l-4 1 1-4z" />
  </Svg>
)

export const IconSettings = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Svg>
)

// The iPhone Share button (box with an arrow up): the install steps point at it.
export const IconShare = (p: P) => (
  <Svg {...p}>
    <path d="M12 15V3M8 7l4-4 4 4M7 10H5.5A1.5 1.5 0 0 0 4 11.5v8A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H17" />
  </Svg>
)

// "Aggiungi alla schermata Home" in the iPhone share sheet.
export const IconAddSquare = (p: P) => (
  <Svg {...p}>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="M12 8.5v7M8.5 12h7" />
  </Svg>
)

// A browser menu (⋮).
export const IconMenuDots = (p: P) => (
  <Svg {...p}>
    <path d="M12 5.5h.01M12 12h.01M12 18.5h.01" strokeWidth={3} />
  </Svg>
)

export const IconPencil = (p: P) => (
  <Svg {...p}>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
    <path d="m13.5 6.5 4 4" />
  </Svg>
)

export const IconTrash = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 7h15M10 11v6M14 11v6M6 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1 1 0 0 1 10 3.5h4a1 1 0 0 1 1 1V7" />
  </Svg>
)

// Free activities (shared/training ACTIVITIES), in the same stroke style; anything else is the gym.
const ACTIVITY_ICONS: Record<string, ReactNode> = {
  corsa: (
    <>
      <circle cx="14.5" cy="4.5" r="1.5" />
      <path d="M13.5 7.5 11 13l3 2.5-1 4.5M11 13l-2.5 2.5H5M8 9.5l2.5-2h3l2.5 3 2.5-1" />
    </>
  ),
  camminata: (
    <>
      <circle cx="12.5" cy="4" r="1.5" />
      <path d="M12.5 7l-.5 6-2.5 7M12 13l2.5 3 .5 4M12.5 8.5 9.5 11M12.5 8.5l2.5 2.5" />
    </>
  ),
  bici: (
    <>
      <circle cx="6" cy="16" r="3.5" />
      <circle cx="18" cy="16" r="3.5" />
      <path d="M6 16l3.5-6.5H15L18 16M9.5 9.5 12 16h-6M13.5 6.5H16" />
    </>
  ),
  corda: <path d="M5 3.5v5M19 3.5v5M5 8.5c0 10 14 10 14 0" />,
  nuoto: (
    <>
      <circle cx="16" cy="7" r="1.5" />
      <path d="M3 18c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M5 13.5l5-4 3 2.5 4-1.5" />
    </>
  ),
  hiit: <path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z" />,
  padel: (
    <>
      <circle cx="9" cy="9" r="6" />
      <circle cx="19.5" cy="4.5" r="1.5" />
      <path d="M3.6 7h10.8M3.6 11h10.8M7 3.4v11.2M11 3.4v11.2M13.3 13.3 20 20" />
    </>
  ),
  calcio: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8l3 2.2-1.1 3.6h-3.8L9 10.2zM12 8V3M15 10.2l4.5-1.5M13.9 13.8l2.6 3.9M10.1 13.8l-2.6 3.9M9 10.2l-4.5-1.5" />
    </>
  ),
  basket: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3v18M5.6 5.6c3.2 3.2 3.2 9.6 0 12.8M18.4 5.6c-3.2 3.2-3.2 9.6 0 12.8" />
    </>
  ),
  arrampicata: <path d="M3 20l6.5-11 4 6.5 2.5-3.5 5 8zM9.5 9V4l3 1.5-3 1.5" />,
  yoga: (
    <>
      <circle cx="12" cy="5" r="1.5" />
      <path d="M12 8v5M6 10.5l6 1.5 6-1.5M7 19l5-6 5 6M4.5 19h15" />
    </>
  ),
}

export const ActivityIcon = ({ id, className }: P & { id: string | null | undefined }) => {
  const icon = id ? ACTIVITY_ICONS[id] : undefined
  return icon ? <Svg className={className}>{icon}</Svg> : <IconDumbbell className={className} />
}
