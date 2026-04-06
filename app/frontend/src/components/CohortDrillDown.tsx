import { useEffect, useState, useCallback } from 'react'
import { fetchCohorts, type CohortRow } from '../api/cohorts'
import { cohortFlagExplanation, cohortFlagSummary } from '../utils/cohortFlagExplanation'
import RiskPill from './shared/RiskPill'
import PriorityBadge from './shared/PriorityBadge'

type SortKey = 'high_risk_probability' | 'race' | 'gender' | 'oncogrid_priority'

interface CohortDrillDownProps {
  state: string
  cancerSite: string
  onBack: () => void
  theme: 'dark' | 'light'
}

export default function CohortDrillDown({ state, cancerSite, onBack, theme }: CohortDrillDownProps) {
  const isDark = theme === 'dark'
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
      className={`px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider cursor-pointer select-none ${
        isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
      }`}
      onClick={() => handleSort(col)}
    >
      {label}
      {sortKey === col && <span className="ml-1">{sortAsc ? '↑' : '↓'}</span>}
    </th>
  )

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Breadcrumb */}
      <div className={`px-4 py-3 border-b shrink-0 ${isDark ? 'border-slate-700' : 'border-slate-200'}`}>
        <div className={`flex items-center gap-1 text-xs mb-2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          <button onClick={onBack} className={isDark ? 'hover:text-white transition-colors' : 'hover:text-slate-900 transition-colors'}>All States</button>
          <span>›</span>
          <button onClick={onBack} className={isDark ? 'hover:text-white transition-colors' : 'hover:text-slate-900 transition-colors'}>{state}</button>
          <span>›</span>
          <span className={`truncate max-w-48 ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{cancerSite}</span>
        </div>
        <button
          onClick={onBack}
          className={`text-xs transition-colors flex items-center gap-1 ${
            isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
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
          <div className={`flex items-center justify-center h-32 text-sm ${isDark ? 'text-slate-500' : 'text-slate-600'}`}>
            Loading cohorts…
          </div>
        )}
        {error && (
          <div className="px-4 py-4 text-red-400 text-sm">{error}</div>
        )}
        {!loading && !error && (
          <table className="w-full text-sm">
            <thead className={`sticky top-0 border-b ${isDark ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
              <tr>
                <SortHeader label="Race" col="race" />
                <SortHeader label="Gender" col="gender" />
                <SortHeader label="Risk Prob." col="high_risk_probability" />
                <SortHeader label="Priority" col="oncogrid_priority" />
                <th
                  className={`px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider ${
                    isDark ? 'text-slate-400' : 'text-slate-600'
                  }`}
                  title="Why this cohort received its OncoGrid priority and how the GBC model scored it. Hover a row for the full explanation."
                >
                  Why flagged
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row, i) => (
                <tr key={i} className={`border-b ${isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <td className={`px-3 py-2 text-xs ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{row.race}</td>
                  <td className={`px-3 py-2 text-xs ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{row.gender}</td>
                  <td className="px-3 py-2">
                    <RiskPill probability={row.high_risk_probability} />
                  </td>
                  <td className="px-3 py-2">
                    <PriorityBadge priority={row.oncogrid_priority} />
                  </td>
                  <td
                    className={`px-3 py-2 text-xs max-w-[14rem] ${isDark ? 'text-slate-300' : 'text-slate-700'}`}
                    title={cohortFlagExplanation(row)}
                  >
                    <span className="cursor-help border-b border-dotted border-current/40">
                      {cohortFlagSummary(row.oncogrid_priority)}
                    </span>
                  </td>
                </tr>
              ))}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={5} className={`px-3 py-8 text-center text-xs ${isDark ? 'text-slate-500' : 'text-slate-600'}`}>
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
