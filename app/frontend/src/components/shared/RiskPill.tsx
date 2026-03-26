interface RiskPillProps {
  probability: number | null
}

export default function RiskPill({ probability }: RiskPillProps) {
  if (probability === null || probability === undefined) {
    return <span className="text-xs text-slate-500">—</span>
  }

  const pct = Math.round(probability * 100)
  let bg = 'bg-slate-600'
  if (probability > 0.75) bg = 'bg-red-600'
  else if (probability >= 0.5) bg = 'bg-orange-500'
  else bg = 'bg-green-700'

  return (
    <span className={`${bg} text-white text-xs font-mono px-2 py-0.5 tabular-nums`}>
      {pct}%
    </span>
  )
}
