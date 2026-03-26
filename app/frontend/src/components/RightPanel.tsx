import { type ReactNode } from 'react'

interface RightPanelProps {
  open: boolean
  onClose: () => void
  children: ReactNode
}

export default function RightPanel({ open, onClose, children }: RightPanelProps) {
  return (
    <aside
      className={`
        shrink-0 w-80 flex flex-col border-l border-slate-700 overflow-hidden
        transition-all duration-300 ease-in-out
        ${open ? 'translate-x-0' : 'translate-x-full w-0 border-l-0'}
      `}
      style={{ backgroundColor: '#0f172a' }}
    >
      <div className="flex items-center justify-end px-3 py-2 border-b border-slate-700 shrink-0">
        <button
          onClick={onClose}
          className="text-slate-400 hover:text-white transition-colors p-1"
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
