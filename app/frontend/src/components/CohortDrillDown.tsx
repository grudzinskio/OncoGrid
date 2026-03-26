import { useEffect, useState, useCallback } from 'react'
import { fetchCohorts, type CohortRow } from '../api/cohorts'
import RiskPill from './shared/RiskPill'
import PriorityBadge from './shared/PriorityBadge'

type SortKey = 'high_risk_probability' | 'race' | 'gender' | 'oncogrid_priority'

interface CohortDrillDownProps {
  state: string
  cancerSite: string
  onBack: () => void
}

export default function CohortDrillDown({ state, cancerSite, onBack }: CohortDrillDownProps) {
  const [cohorts, setCohorts] = useState<CohortRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>('high_risk_probability')
  const [sortAsc, setSortAsc] = useState(false)

  useEffect(() => {
    setLoading(true)
    setError(null)
    fetchCohorts(state, cancerSite)
      .then(data => setCohorts(data.cohorts))
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false))
  }, [state, cancerSite])

  const handleSort = useCallback((key: SortKey) => {
    if (key === sortKey) setSortAsc(a => !a)
    else { setSortKey(key); setSortAsc(false) }
  }, [sortKey])

  const sorted = [...cohorts].sort((a, b) => {
    let aVal: string | number | null = a[sortKey]
    let bVal: string | number | null = b[sortKey]
    if (aVal === null) aVal = -Infinity
    if (bVal === null) bVal = -Infinity
    if (typeof aVal === 'string' && typeof bVal === 'string') {
      return sortAsc ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal)
    }
    return sortAsc ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number)
  })

  const highPriority = cohorts.filter(c => c.oncogrid_priority === 'HIGH_PRIORITY')
  const topRisk = highPriority.sort((a, b) => (b.high_risk_probability ?? 0) - (a.high_risk_probability ?? 0))[0]

  const SortHeader = ({ label, col }: { label: string; col: SortKey }) => (
    <th
      className="px-3 py-2 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider cursor-pointer select-none hover:text-white"
      onClick={() => handleSort(col)}
    >
      {label}
      {sortKey === col && <span className="ml-1">{sortAsc ? '↑' : '↓'}</span>}
    </th>
  )

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Breadcrumb */}
      <div className="px-4 py-3 border-b border-slate-700 shrink-0">
        <div className="flex items-center gap-1 text-xs text-slate-400 mb-2">
          <button onClick={onBack} className="hover:text-white transition-colors">All States</button>
          <span>›</span>
          <button onClick={onBack} className="hover:text-white transition-colors">{state}</button>
          <span>›</span>
          <span className="text-slate-200 truncate max-w-48">{cancerSite}</span>
        </div>
        <button
          onClick={onBack}
          className="text-xs text-slate-400 hover:text-white transition-colors flex items-center gap-1"
        >
          <span>←</span> Back to Map
        </button>
      </div>

      {/* Alert banner */}
      {!loading && highPriority.length > 0 && (
        <div className="bg-red-700 px-4 py-2 shrink-0">
          <p className="text-white text-xs font-semibold">
            {highPriority.length} cohort{highPriority.length !== 1 ? 's' : ''} flagged HIGH PRIORITY
            {topRisk && (
              <>
                {' · '}Top risk: {topRisk.race} {topRisk.gender}
                {' · '}
                {topRisk.high_risk_probability !== null
                  ? `${Math.round(topRisk.high_risk_probability * 100)}%`
                  : '—'}
              </>
            )}
          </p>
        </div>
      )}

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {loading && (
          <div className="flex items-center justify-center h-32 text-slate-500 text-sm">
            Loading cohorts…
          </div>
        )}
        {error && (
          <div className="px-4 py-4 text-red-400 text-sm">{error}</div>
        )}
        {!loading && !error && (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-900 border-b border-slate-700">
              <tr>
                <SortHeader label="Race" col="race" />
                <SortHeader label="Gender" col="gender" />
                <SortHeader label="Risk Prob." col="high_risk_probability" />
                <SortHeader label="Priority" col="oncogrid_priority" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((row, i) => (
                <tr key={i} className="border-b border-slate-700 hover:bg-slate-800">
                  <td className="px-3 py-2 text-slate-200 text-xs">{row.race}</td>
                  <td className="px-3 py-2 text-slate-200 text-xs">{row.gender}</td>
                  <td className="px-3 py-2">
                    <RiskPill probability={row.high_risk_probability} />
                  </td>
                  <td className="px-3 py-2">
                    <PriorityBadge priority={row.oncogrid_priority} />
                  </td>
                </tr>
              ))}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-slate-500 text-xs">
                    No cohort data available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
