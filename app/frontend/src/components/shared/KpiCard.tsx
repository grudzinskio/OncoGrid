interface KpiCardProps {
  label: string
  value: string | number
  accent?: boolean
  theme?: 'dark' | 'light'
}

export default function KpiCard({ label, value, accent = false, theme = 'dark' }: KpiCardProps) {
  const isDark = theme === 'dark'
  return (
    <div
      className={`relative rounded-lg border p-3 flex flex-col gap-1 overflow-hidden transition-shadow ${
        isDark
          ? 'border-slate-700 bg-slate-800/60 shadow-sm shadow-black/20'
          : 'border-slate-200 bg-white shadow-sm shadow-slate-200/80'
      }`}
    >
      {/* Colored left-border accent */}
      <div
        className={`absolute left-0 top-0 bottom-0 w-0.5 rounded-l-lg ${
          accent ? 'bg-red-500' : 'bg-blue-500'
        }`}
      />
      <span className={`text-[10px] font-bold uppercase tracking-widest ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
        {label}
      </span>
      <span
        className={`text-2xl font-bold tabular-nums leading-none ${
          accent ? 'text-red-500' : (isDark ? 'text-white' : 'text-slate-900')
        }`}
      >
        {typeof value === 'number' ? value.toLocaleString() : value}
      </span>
    </div>
  )
}
