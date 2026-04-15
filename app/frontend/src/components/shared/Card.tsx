import { cn } from '../../utils/cn'

export default function Card({
  children,
  theme,
  className,
}: {
  children: React.ReactNode
  theme: 'dark' | 'light'
  className?: string
}) {
  const isDark = theme === 'dark'
  return (
    <div
      className={cn(
        'rounded-xl border',
        isDark ? 'border-slate-700/70 bg-slate-900/70 shadow-panel' : 'border-slate-200 bg-white shadow-sm',
        className,
      )}
    >
      {children}
    </div>
  )
}

