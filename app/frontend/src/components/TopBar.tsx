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
      className={`relative flex items-center justify-between px-5 h-13 border-b shrink-0 z-10 ${
        isDark ? 'border-sky-900/40 bg-[#07101d]' : 'border-slate-200 bg-white'
      }`}
    >
      {/* Gradient line at bottom — red alert fading into sky-blue data color */}
      <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-sky-500/40 via-sky-400/20 to-transparent pointer-events-none" />

      {/* Left: Wordmark + tagline */}
      <div className="flex items-center gap-3">
        {/* Logo mark */}
        <div className={`relative flex items-center justify-center w-8 h-8 rounded-lg shrink-0 ${
          isDark ? 'bg-red-500/10 border border-red-500/25' : 'bg-red-50 border border-red-200'
        }`}>
          <svg viewBox="0 0 24 24" fill="none" strokeWidth={2} stroke="currentColor" className="w-4.5 h-4.5 text-red-500" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.745 3A23.933 23.933 0 003 12c0 3.183.62 6.22 1.745 9M19.255 3A23.933 23.933 0 0121 12c0 3.183-.62 6.22-1.745 9M8.25 8.885l1.444-.89a.75.75 0 011.105.402l2.402 7.206a.75.75 0 001.104.401l1.445-.889m-8.5.5l.948-1.895A.75.75 0 018.5 13.5h7a.75.75 0 01.671 1.077L15.25 17.5" />
          </svg>
        </div>

        <div className="flex items-center gap-2.5">
          <span className={`font-bold tracking-tight text-[15px] ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Onco<span className="text-red-500">Grid</span> AI
          </span>
          <span className={`hidden sm:inline text-xs px-2.5 py-0.5 rounded-full border font-medium tracking-wide ${
            isDark
              ? 'border-slate-700 bg-slate-800 text-slate-400'
              : 'border-slate-200 bg-slate-100 text-slate-500'
          }`}>
            Population Health Intelligence
          </span>
        </div>
      </div>

      {/* Right: metadata chips + theme toggle */}
      <div className="flex items-center gap-2.5">
        {/* Data source chip */}
        <span className={`hidden lg:inline text-[11px] px-2 py-0.5 rounded border ${
          isDark ? 'border-slate-700 bg-slate-800/60 text-slate-400' : 'border-slate-200 bg-slate-50 text-slate-500'
        }`}>
          CDC 1999–2016
        </span>

        {/* Model chip — sky accent for data confidence */}
        <span className={`hidden md:inline text-[11px] px-2 py-0.5 rounded border font-mono ${
          isDark ? 'border-sky-900/60 bg-sky-950/40 text-sky-400' : 'border-sky-200 bg-sky-50 text-sky-700'
        }`}>
          GBC · AUC 0.9781
        </span>

        {/* High-risk cohorts — live-style chip */}
        <span className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border font-semibold ${
          isDark ? 'border-red-800/60 bg-red-950/50 text-red-400' : 'border-red-200 bg-red-50 text-red-600'
        }`}>
          <span className="relative flex h-1.5 w-1.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
          </span>
          2,804 high-risk cohorts
        </span>

        {/* Divider */}
        <span className={`hidden sm:block w-px h-4 ${isDark ? 'bg-slate-700' : 'bg-slate-200'}`} />

        {/* Theme toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className={`flex items-center justify-center w-8 h-8 rounded-lg border transition-all ${
            isDark
              ? 'border-slate-700 text-slate-400 hover:text-white hover:border-slate-500 hover:bg-slate-800'
              : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:border-slate-300 hover:bg-slate-100'
          }`}
        >
          {isDark ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </header>
  )
}
