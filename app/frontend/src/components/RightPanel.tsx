import { type ReactNode } from 'react'

interface RightPanelProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  theme: 'dark' | 'light'
  stateName?: string | null
}

export default function RightPanel({ open, onClose, children, theme, stateName }: RightPanelProps) {
  const isDark = theme === 'dark'
  return (
    <aside
      className={`
        absolute right-0 top-0 bottom-0 z-40 w-[28rem] max-w-[min(28rem,calc(100vw-4.5rem))]
        flex flex-col overflow-hidden
        transform transition-transform duration-300 ease-in-out
        ${open ? 'translate-x-0' : 'translate-x-full pointer-events-none'}
        ${isDark
          ? 'border-l border-sky-900/40 bg-[#07101d]/95 backdrop-blur-sm'
          : 'border-l border-slate-200 bg-white/95 backdrop-blur-sm'}
      `}
      style={{ boxShadow: open ? (isDark ? '-8px 0 32px rgba(0,0,0,0.5)' : '-4px 0 20px rgba(0,0,0,0.08)') : 'none' }}
    >
      {/* Panel header */}
      <div className={`relative flex items-center justify-between px-4 py-3 shrink-0 overflow-hidden ${
        isDark ? 'border-b border-sky-900/40' : 'border-b border-slate-200'
      }`}>
        {/* Gradient accent bar at top — sky blue for informational panel */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-sky-500 via-sky-400/60 to-transparent" />

        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`flex items-center justify-center w-7 h-7 rounded-lg shrink-0 ${
            isDark ? 'bg-sky-500/10 border border-sky-500/25' : 'bg-sky-50 border border-sky-200'
          }`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-3.5 h-3.5 text-sky-400" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
            </svg>
          </div>
          <div className="min-w-0">
            {stateName ? (
              <>
                <div className={`text-sm font-bold leading-tight truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {stateName}
                </div>
                <div className={`text-[10px] font-medium tracking-wide uppercase mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                  State Intelligence Report
                </div>
              </>
            ) : (
              <span className={`text-sm ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>State Detail</span>
            )}
          </div>
        </div>

        <button
          onClick={onClose}
          title="Close panel"
          className={`shrink-0 flex items-center justify-center w-7 h-7 rounded-lg border transition-all ${
            isDark
              ? 'border-slate-700 text-slate-400 hover:text-white hover:border-slate-500 hover:bg-slate-700/60'
              : 'border-slate-200 text-slate-400 hover:text-slate-900 hover:border-slate-300 hover:bg-slate-100'
          }`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-3.5 h-3.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto panel-scroll">
        {children}
      </div>
    </aside>
  )
}
