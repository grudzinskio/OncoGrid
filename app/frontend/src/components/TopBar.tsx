interface TopBarProps {
  theme: 'dark' | 'light'
  onToggleTheme: () => void
}

export default function TopBar({ theme, onToggleTheme }: TopBarProps) {
  const isDark = theme === 'dark'
  return (
    <header
      className={`flex items-center justify-between px-4 h-10 border-b shrink-0 z-10 ${
        isDark ? 'border-slate-700 bg-slate-900 text-white' : 'border-slate-200 bg-slate-50 text-slate-900'
      }`}
    >
      <span className="font-bold tracking-tight text-sm">
        Onco<span className="text-red-500">Grid</span> AI
      </span>
      <div className="flex items-center gap-3">
        <span className={`text-xs ${isDark ? 'text-slate-500' : 'text-slate-600'}`}>
          CDC Cancer Data 1999–2016&nbsp;·&nbsp;GBC Model&nbsp;·&nbsp;AUC 0.9781
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          className={`px-2 py-1 text-xs rounded border transition-colors ${
            isDark
              ? 'border-slate-600 text-slate-200 hover:bg-slate-800'
              : 'border-slate-300 text-slate-700 hover:bg-slate-100'
          }`}
          title="Toggle theme"
        >
          {isDark ? 'Light' : 'Dark'}
        </button>
      </div>
    </header>
  )
}
