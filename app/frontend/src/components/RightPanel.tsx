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
        shrink-0 w-80 flex flex-col overflow-hidden
        transition-all duration-300 ease-in-out
        ${open ? 'translate-x-0' : 'translate-x-full w-0 border-l-0'}
        ${isDark ? 'border-l border-slate-700 bg-slate-900' : 'border-l border-slate-200 bg-white'}
      `}
    >
      {/* Panel header: state name + close button */}
      <div className={`flex items-center justify-between px-3 py-2.5 border-b shrink-0 ${
        isDark ? 'border-slate-700' : 'border-slate-200'
      }`}>
        <div className="flex items-center gap-2 min-w-0">
          {/* Pin/location icon */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 text-red-500 shrink-0" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
          </svg>
          {stateName ? (
            <span className={`text-sm font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {stateName}
            </span>
          ) : (
            <span className={`text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>State Detail</span>
          )}
        </div>
        <button
          onClick={onClose}
          title="Close panel"
          className={`shrink-0 flex items-center justify-center w-6 h-6 rounded transition-colors ${
            isDark
              ? 'text-slate-400 hover:text-white hover:bg-slate-700'
              : 'text-slate-400 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {children}
      </div>
    </aside>
  )
}
