import { Clipboard, FlaskConical } from 'lucide-react'
import { ACCENT } from '../theme'

export type NavView = 'map' | 'cohorts' | 'planner' | 'forecast'

interface LeftNavProps {
  activeView: NavView
  onNavigate: (view: NavView) => void
  theme: 'dark' | 'light'
  agentTestMode?: boolean
  onToggleAgentTestMode?: () => void
  onLoadAgentPrompt?: () => void
}

const iconClass = 'h-[22px] w-[22px] shrink-0'

const NAV_ITEMS: { view: NavView; label: string; icon: JSX.Element }[] = [
  {
    view: 'map',
    label: 'Map',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={iconClass} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503-10.498l4.875-2.437A.75.75 0 0121 5.5v13.627a.75.75 0 01-.924.729l-5.326-1.332a1.5 1.5 0 00-.726 0l-5.04 1.26a1.5 1.5 0 01-.726 0L3.124 18.4A.75.75 0 013 17.627V3.873a.75.75 0 01.503-.709l4.875-1.218A1.5 1.5 0 019 2.25h.75" />
      </svg>
    ),
  },
  {
    view: 'cohorts',
    label: 'Cohorts',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={iconClass} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
      </svg>
    ),
  },
  {
    view: 'planner',
    label: 'Planner',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={iconClass} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5M9 11.25v1.5M12 9v3.75m3-6v6" />
      </svg>
    ),
  },
  {
    view: 'forecast',
    label: 'Forecast',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={iconClass} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
      </svg>
    ),
  },
]

export default function LeftNav({
  activeView,
  onNavigate,
  theme,
  agentTestMode = false,
  onToggleAgentTestMode,
  onLoadAgentPrompt,
}: LeftNavProps) {
  const isDark = theme === 'dark'
  return (
    <nav
      className={`flex flex-col items-center py-3 gap-0.5 shrink-0 w-[4.5rem] border-r ${
        isDark ? 'border-sky-900/40 bg-[#07101d]' : 'border-slate-200 bg-slate-50'
      }`}
    >
      <div className="flex flex-1 flex-col items-center gap-0.5 w-full">
        {NAV_ITEMS.map(({ view, label, icon }) => {
        const isActive = activeView === view
        return (
          <button
            key={view}
            onClick={() => onNavigate(view)}
            title={label}
            className={`relative flex flex-col items-center justify-center w-[calc(100%-12px)] py-3 gap-1.5 rounded-xl transition-all ${
              isActive
                ? (isDark
                    ? 'text-sky-100 bg-sky-950/60 shadow-sm ring-1 ring-sky-800/40'
                    : 'text-sky-800 bg-sky-100/80 ring-1 ring-sky-200')
                : (isDark
                    ? 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/30'
                    : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200/50')
            }`}
          >
            {/* Active accent bar */}
            {isActive && (
              <span
                className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full"
                style={{ backgroundColor: ACCENT }}
              />
            )}
            <span className={`transition-colors ${isActive ? 'opacity-100' : 'opacity-70'}`}>
              {icon}
            </span>
            <span
              className={`text-[11px] leading-tight tracking-tight text-center font-medium ${
                isActive ? 'font-semibold' : ''
              }`}
            >
              {label}
            </span>
          </button>
        )
        })}
      </div>

      <div
        className={`mt-auto flex w-full flex-col items-center gap-1 border-t px-1.5 pt-2 ${
          isDark ? 'border-slate-800/80' : 'border-slate-200'
        }`}
      >
        <button
          type="button"
          title={agentTestMode ? 'Agent test mode on' : 'Agent test mode off'}
          onClick={onToggleAgentTestMode}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
            agentTestMode
              ? (isDark ? 'border-amber-500/50 bg-amber-500/15 text-amber-200' : 'border-amber-300 bg-amber-50 text-amber-800')
              : (isDark ? 'border-transparent text-slate-600 hover:bg-slate-800/50 hover:text-slate-300' : 'border-transparent text-slate-400 hover:bg-slate-200/60 hover:text-slate-700')
          }`}
        >
          <FlaskConical className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Load agent slide prompt"
          onClick={onLoadAgentPrompt}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
            isDark
              ? 'border-transparent text-slate-600 hover:bg-slate-800/50 hover:text-slate-300'
              : 'border-transparent text-slate-400 hover:bg-slate-200/60 hover:text-slate-700'
          }`}
        >
          <Clipboard className="h-4 w-4" />
        </button>
      </div>
    </nav>
  )
}
