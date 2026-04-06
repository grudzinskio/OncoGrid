interface KpiCardProps {
  label: string
  value: string | number
  accent?: boolean
  theme?: 'dark' | 'light'
}

export default function KpiCard({ label, value, accent = false, theme = 'dark' }: KpiCardProps) {
  const isDark = theme === 'dark'
  return (
    <div className={`border p-3 flex flex-col gap-1 ${isDark ? 'border-slate-700' : 'border-slate-200 bg-white'}`}>
      <span className={`text-xs uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{label}</span>
      <span
        className={`text-xl font-bold tabular-nums ${accent ? 'text-red-500' : (isDark ? 'text-white' : 'text-slate-900')}`}
      >
        {typeof value === 'number' ? value.toLocaleString() : value}
      </span>
    </div>
  )
}
