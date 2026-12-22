export type IconName =
  | 'book'
  | 'arrow'
  | 'check'
  | 'info'
  | 'file'
  | 'home'
  | 'chart'
  | 'calendar'
  | 'settings'
  | 'sync'

interface IconProps {
  name: IconName
  className?: string
}

export function Icon({ name, className }: IconProps) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {name === 'book' && <><path d="M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3Z" /><path d="M12 6v15" /></>}
      {name === 'arrow' && <><path d="M4 12h16" /><path d="m14 6 6 6-6 6" /></>}
      {name === 'check' && <path d="m5 12 4 4L19 6" />}
      {name === 'info' && <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7h.01" /></>}
      {name === 'file' && <><path d="M14 3H5v18h14V8Z" /><path d="M14 3v5h5M8 12h8M8 16h5" /></>}
      {name === 'home' && <path d="m4 11 8-7 8 7v8a2 2 0 0 1-2 2h-4v-6h-4v6H6a2 2 0 0 1-2-2Z" />}
      {name === 'chart' && <><path d="M4 20V5M4 20h16" /><path d="M8 16v-5M13 16V8M18 16v-3" /></>}
      {name === 'calendar' && <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 11h18" /></>}
      {name === 'settings' && <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>}
      {name === 'sync' && <><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" /><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" /><path d="M3 21v-5h5M21 3v5h-5" /></>}
    </svg>
  )
}
