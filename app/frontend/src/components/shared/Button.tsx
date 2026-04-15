import { cn } from '../../utils/cn'

type Variant = 'primary' | 'secondary' | 'ghost'
type Size = 'sm' | 'md'

export default function Button({
  children,
  theme,
  variant = 'secondary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  theme: 'dark' | 'light'
  variant?: Variant
  size?: Size
}) {
  const isDark = theme === 'dark'
  const base = 'inline-flex items-center justify-center gap-1.5 rounded-md border transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
  const sizes = size === 'sm' ? 'text-xs px-2.5 py-1.5' : 'text-xs px-3 py-2'

  const variants: Record<Variant, string> = {
    primary: isDark
      ? 'border-red-500/40 bg-red-600 text-white hover:bg-red-500'
      : 'border-red-600/30 bg-red-600 text-white hover:bg-red-700',
    secondary: isDark
      ? 'border-slate-600 text-slate-200 hover:border-slate-400 hover:bg-slate-800'
      : 'border-slate-300 text-slate-700 hover:border-slate-400 hover:bg-slate-100',
    ghost: isDark
      ? 'border-transparent text-slate-300 hover:bg-slate-800 hover:text-white'
      : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  }

  return (
    <button className={cn(base, sizes, variants[variant], className)} {...props}>
      {children}
    </button>
  )
}

