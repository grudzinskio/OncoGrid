import { cn } from '../../utils/cn'

export default function SectionHeader({
  title,
  subtitle,
  theme,
  right,
  className,
}: {
  title: string
  subtitle?: string
  theme: 'dark' | 'light'
  right?: React.ReactNode
  className?: string
}) {
  const isDark = theme === 'dark'
  return (
    <div className={cn('flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="w-1 h-4 rounded-full bg-red-500 shrink-0" aria-hidden />
          <h3 className={cn('text-[11px] font-semibold uppercase tracking-widest', isDark ? 'text-slate-300' : 'text-slate-600')}>
            {title}
          </h3>
        </div>
        {subtitle && (
          <p className={cn('mt-1 text-xs leading-snug', isDark ? 'text-slate-400' : 'text-slate-500')}>
            {subtitle}
          </p>
        )}
      </div>
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  )
}

