interface KpiCardProps {
  label: string
  value: string | number
  accent?: boolean
}

export default function KpiCard({ label, value, accent = false }: KpiCardProps) {
  return (
    <div className="border border-slate-700 p-3 flex flex-col gap-1">
      <span className="text-xs text-slate-400 uppercase tracking-wider">{label}</span>
      <span
        className={`text-xl font-bold tabular-nums ${accent ? 'text-red-500' : 'text-white'}`}
      >
        {typeof value === 'number' ? value.toLocaleString() : value}
      </span>
    </div>
  )
}
