export default function TopBar() {
  return (
    <header className="flex items-center justify-between px-4 h-10 border-b border-slate-700 shrink-0 z-10" style={{ backgroundColor: '#0f172a' }}>
      <span className="text-white font-bold tracking-tight text-sm">
        Onco<span className="text-red-500">Grid</span> AI
      </span>
      <span className="text-slate-500 text-xs">
        CDC Cancer Data 1999–2016&nbsp;·&nbsp;GBC Model&nbsp;·&nbsp;AUC 0.9781
      </span>
    </header>
  )
}
