import { type ReactNode } from 'react'
import TopBar from './TopBar'
import LeftNav, { type NavView } from './LeftNav'
import RightPanel from './RightPanel'

interface LayoutProps {
  activeView: NavView
  onNavigate: (view: NavView) => void
  rightPanelOpen: boolean
  onClosePanel: () => void
  rightPanelContent: ReactNode
  children: ReactNode
}

export default function Layout({
  activeView,
  onNavigate,
  rightPanelOpen,
  onClosePanel,
  rightPanelContent,
  children,
}: LayoutProps) {
  return (
    <div className="flex flex-col h-screen bg-slate-950 text-white overflow-hidden">
      <TopBar />
      <div className="flex flex-1 overflow-hidden">
        <LeftNav activeView={activeView} onNavigate={onNavigate} />
        <main className="flex-1 overflow-hidden relative">
          {children}
        </main>
        <RightPanel open={rightPanelOpen} onClose={onClosePanel}>
          {rightPanelContent}
        </RightPanel>
      </div>
    </div>
  )
}
