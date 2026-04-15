import { cn } from '../../utils/cn'

export default function Input({
  theme,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { theme: 'dark' | 'light' }) {
  const isDark = theme === 'dark'
  return (
    <input
      className={cn(
        'w-full rounded-md border px-3 py-2 text-xs outline-none transition-colors',
        isDark
          ? 'border-slate-700 bg-slate-900/60 text-slate-100 placeholder:text-slate-500 focus:border-slate-500'
          : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-slate-400',
        className,
      )}
      {...props}
    />
  )
}

