import { useId } from 'react'
import { cn } from '../../utils/cn'

export default function Tooltip({
  label,
  theme,
  children,
  className,
}: {
  label: string
  theme: 'dark' | 'light'
  children: React.ReactNode
  className?: string
}) {
  const isDark = theme === 'dark'
  const id = useId()
  return (
    <span className={cn('relative inline-flex group', className)}>
      <span aria-describedby={id} tabIndex={0} className="inline-flex outline-none">
        {children}
      </span>
      <span
        id={id}
        role="tooltip"
        className={cn(
          'pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-64 -translate-x-1/2 rounded-lg border px-3 py-2 text-[11px] leading-snug opacity-0 shadow-lg backdrop-blur-sm transition-opacity',
          'group-hover:opacity-100 group-focus-within:opacity-100',
          isDark ? 'border-slate-700 bg-slate-900/95 text-slate-200' : 'border-slate-200 bg-white/95 text-slate-700',
        )}
      >
        {label}
      </span>
    </span>
  )
}

