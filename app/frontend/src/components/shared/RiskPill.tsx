interface RiskPillProps {
  probability: number | null
}

export default function RiskPill({ probability }: RiskPillProps) {
  if (probability === null || probability === undefined) {
    return <span className="text-xs text-slate-500 font-mono">—</span>
  }

  const pct = Math.round(probability * 100)
  let bg: string
  let ring: string
  if (probability > 0.75) {
    bg = 'bg-red-600'
    ring = 'ring-red-500/30'
  } else if (probability >= 0.5) {
    bg = 'bg-orange-500'
    ring = 'ring-orange-400/30'
  } else {
    bg = 'bg-emerald-700'
    ring = 'ring-emerald-500/30'
  }

  return (
    <span className={`inline-block ${bg} text-white text-[11px] font-mono font-semibold px-2 py-0.5 rounded ring-1 ${ring} tabular-nums`}>
      {pct}%
    </span>
  )
}
