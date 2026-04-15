import { type ReactNode } from 'react'
import TopBar from './TopBar'
import LeftNav, { type NavView } from './LeftNav'
import RightPanel from './RightPanel'

interface LayoutProps {
  activeView: NavView
  onNavigate: (view: NavView) => void
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  rightPanelOpen: boolean
  onClosePanel: () => void
  rightPanelContent: ReactNode
  selectedState?: string | null
  children: ReactNode
}

export default function Layout({
  activeView,
  onNavigate,
  theme,
  onToggleTheme,
  rightPanelOpen,
  onClosePanel,
  rightPanelContent,
  selectedState,
  children,
}: LayoutProps) {
  const isDark = theme === 'dark'
  return (
    <div className={`flex flex-col h-screen overflow-hidden font-sans antialiased ${isDark ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-900'}`}>
      <TopBar theme={theme} onToggleTheme={onToggleTheme} />
      <div className="flex flex-1 overflow-hidden">
        <LeftNav activeView={activeView} onNavigate={onNavigate} theme={theme} />
        <main className="flex-1 overflow-hidden relative">
          {children}
        </main>
        {rightPanelOpen && (
          <RightPanel open={rightPanelOpen} onClose={onClosePanel} theme={theme} stateName={selectedState}>
            {rightPanelContent}
          </RightPanel>
        )}
      </div>
    </div>
  )
}
