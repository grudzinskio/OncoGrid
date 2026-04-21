import type { ReactNode } from 'react'

interface KpiCardProps {
  label: string
  value: string | number
  accent?: boolean
  theme?: 'dark' | 'light'
  icon?: ReactNode
}

export default function KpiCard({ label, value, accent = false, theme = 'dark', icon }: KpiCardProps) {
  const isDark = theme === 'dark'
  return (
    <div
      className={`relative rounded-xl border p-3 flex flex-col gap-1.5 overflow-hidden transition-shadow ${
        isDark
          ? 'border-slate-700/80 bg-slate-800/50 shadow-sm shadow-black/30 hover:border-slate-600/80'
          : 'border-slate-200 bg-white shadow-sm shadow-slate-200/80 hover:border-slate-300'
      }`}
    >
      {/* Colored left-border accent */}
      <div
        className={`absolute left-0 top-0 bottom-0 w-[3px] rounded-l-xl ${
          accent ? 'bg-red-500' : 'bg-sky-500/80'
        }`}
      />

      {/* Top: label + icon */}
      <div className="flex items-center justify-between gap-1">
        <span className={`text-[10px] font-bold uppercase tracking-widest leading-tight ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          {label}
        </span>
        {icon && (
          <span className={accent ? 'text-red-500/60' : (isDark ? 'text-sky-400/60' : 'text-sky-500/50')}>
            {icon}
          </span>
        )}
      </div>

      {/* Value */}
      <span
        className={`text-2xl font-bold tabular-nums leading-none tracking-tight ${
          accent ? 'text-red-400' : (isDark ? 'text-white' : 'text-slate-900')
        }`}
      >
        {typeof value === 'number' ? value.toLocaleString() : value}
      </span>

      {/* Subtle accent gradient overlay */}
      {accent && (
        <div className="absolute inset-0 pointer-events-none bg-gradient-to-br from-red-500/5 to-transparent rounded-xl" />
      )}
    </div>
  )
}
