import { type ReactNode } from 'react'

interface RightPanelProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  theme: 'dark' | 'light'
}

export default function RightPanel({ open, onClose, children, theme }: RightPanelProps) {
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
      <div className={`flex items-center justify-end px-3 py-2 border-b shrink-0 ${isDark ? 'border-slate-700' : 'border-slate-200'}`}>
        <button
          onClick={onClose}
          className={`transition-colors p-1 ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
          title="Close panel"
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
