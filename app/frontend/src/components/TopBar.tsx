interface TopBarProps {
  theme: 'dark' | 'light'
  onToggleTheme: () => void
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4" aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path strokeLinecap="round" d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
    </svg>
  )
}

export default function TopBar({ theme, onToggleTheme }: TopBarProps) {
  const isDark = theme === 'dark'
  return (
    <header
      className={`flex items-center justify-between px-4 h-11 border-b shrink-0 z-10 ${
        isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'
      }`}
    >
      {/* Wordmark + tagline */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          {/* Small DNA/grid icon */}
          <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-5 h-5 text-red-500 shrink-0" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5M9 11.25v1.5M12 9v3.75m3-6v6" />
          </svg>
          <span className={`font-bold tracking-tight text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Onco<span className="text-red-500">Grid</span> AI
          </span>
        </div>
        <span className={`hidden sm:block text-xs px-2 py-0.5 rounded-full border font-medium ${
          isDark
            ? 'border-slate-700 bg-slate-800 text-slate-400'
            : 'border-slate-200 bg-slate-100 text-slate-500'
        }`}>
          Population Health Intelligence
        </span>
      </div>

      {/* Right side: metadata + theme toggle */}
      <div className="flex items-center gap-3">
        <div className={`hidden md:flex items-center gap-3 text-[11px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
          <span>CDC 1999–2016</span>
          <span className="w-px h-3 bg-current opacity-30" />
          <span>GBC · AUC 0.9781</span>
          <span className="w-px h-3 bg-current opacity-30" />
          <span className="text-red-500 font-semibold">2,804 high-risk cohorts</span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className={`flex items-center justify-center w-7 h-7 rounded-md border transition-colors ${
            isDark
              ? 'border-slate-600 text-slate-300 hover:text-white hover:border-slate-400 hover:bg-slate-800'
              : 'border-slate-300 text-slate-600 hover:text-slate-900 hover:border-slate-400 hover:bg-slate-100'
          }`}
        >
          {isDark ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </header>
  )
}
