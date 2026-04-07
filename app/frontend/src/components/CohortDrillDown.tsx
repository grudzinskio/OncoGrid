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
  const topRisk = [...highPriority].sort((a, b) => (b.high_risk_probability ?? 0) - (a.high_risk_probability ?? 0))[0]

  const SortHeader = ({ label, col }: { label: string; col: SortKey }) => (
    <th
      className={`px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest cursor-pointer select-none transition-colors ${
        sortKey === col
          ? (isDark ? 'text-white' : 'text-slate-900')
          : (isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800')
      }`}
      onClick={() => handleSort(col)}
    >
      {label}
      <span className="ml-1 opacity-60">{sortKey === col ? (sortAsc ? '↑' : '↓') : '↕'}</span>
    </th>
  )

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Sticky page header */}
      <div className={`px-4 py-3 border-b shrink-0 ${isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'}`}>
        {/* Breadcrumb */}
        <div className={`flex items-center gap-1 text-[11px] mb-2 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
          <button
            onClick={onBack}
            className={`transition-colors ${isDark ? 'hover:text-slate-200' : 'hover:text-slate-700'}`}
          >
            All States
          </button>
          <span>›</span>
          <button
            onClick={onBack}
            className={`transition-colors ${isDark ? 'hover:text-slate-200' : 'hover:text-slate-700'}`}
          >
            {state}
          </button>
          <span>›</span>
          <span className={`truncate max-w-52 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>{cancerSite}</span>
        </div>

        {/* Title row */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className={`font-bold text-base leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {cancerSite}
            </h2>
            <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {state} · Demographic Risk Cohorts
            </p>
          </div>
          <button
            onClick={onBack}
            className={`shrink-0 flex items-center gap-1 text-xs px-2.5 py-1.5 rounded border transition-colors ${
              isDark
                ? 'border-slate-600 text-slate-300 hover:text-white hover:border-slate-400'
                : 'border-slate-300 text-slate-600 hover:text-slate-900 hover:border-slate-400'
            }`}
          >
            <span>←</span> Back
          </button>
        </div>
      </div>

      {/* HIGH PRIORITY alert banner */}
      {!loading && highPriority.length > 0 && (
        <div className="bg-red-700 px-4 py-2.5 shrink-0 flex items-center gap-2">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 text-red-200 shrink-0">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
          <p className="text-white text-xs font-semibold">
            {highPriority.length} cohort{highPriority.length !== 1 ? 's' : ''} flagged HIGH PRIORITY
            {topRisk && (
              <>
                {' · '}Top risk: <span className="font-bold">{topRisk.race} · {topRisk.gender}</span>
                {topRisk.high_risk_probability !== null && (
                  <> · <span className="font-mono">{Math.round(topRisk.high_risk_probability * 100)}%</span></>
                )}
              </>
            )}
          </p>
        </div>
      )}

      {/* Table area */}
      <div className="flex-1 overflow-auto">
        {loading && (
          <div className={`flex flex-col items-center justify-center h-32 gap-2 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
            <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
            <span className="text-sm">Loading cohorts…</span>
          </div>
        )}

        {error && !loading && (
          <div className={`mx-4 my-4 p-4 rounded-lg border flex items-start gap-3 ${
            isDark ? 'border-red-800 bg-red-950/50 text-red-300' : 'border-red-200 bg-red-50 text-red-700'
          }`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 mt-0.5 shrink-0">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
            </svg>
            <div>
              <p className="text-xs font-semibold mb-0.5">Failed to load cohort data</p>
              <p className="text-xs opacity-80">{error}</p>
            </div>
          </div>
        )}

        {!loading && !error && (
          <table className="w-full text-sm">
            <thead className={`sticky top-0 z-10 border-b ${isDark ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
              <tr>
                <SortHeader label="Race" col="race" />
                <SortHeader label="Gender" col="gender" />
                <SortHeader label="Risk Prob." col="high_risk_probability" />
                <SortHeader label="Priority" col="oncogrid_priority" />
                <th
                  className={`px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                  title="Why this cohort received its OncoGrid priority. Hover a row for the full explanation."
                >
                  Why Flagged
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row, i) => (
                <tr
                  key={i}
                  className={`border-b transition-colors ${
                    isDark
                      ? `border-slate-700/60 hover:bg-slate-800/70 ${i % 2 === 0 ? '' : 'bg-slate-800/30'}`
                      : `border-slate-100 hover:bg-blue-50/50 ${i % 2 === 0 ? '' : 'bg-slate-50/70'}`
                  }`}
                >
                  <td className={`px-3 py-2 text-xs font-medium ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{row.race}</td>
                  <td className={`px-3 py-2 text-xs ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>{row.gender}</td>
                  <td className="px-3 py-2">
                    <RiskPill probability={row.high_risk_probability} />
                  </td>
                  <td className="px-3 py-2">
                    <PriorityBadge priority={row.oncogrid_priority} />
                  </td>
                  <td
                    className={`px-3 py-2 text-xs max-w-[14rem] ${isDark ? 'text-slate-300' : 'text-slate-600'}`}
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
                  <td colSpan={5}>
                    <div className={`flex flex-col items-center justify-center py-12 gap-2 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-8 h-8 opacity-40">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197" />
                      </svg>
                      <p className="text-sm font-medium">No cohort data available</p>
                      <p className="text-xs opacity-70">This cancer site may not have demographic breakdowns in the model output.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer count */}
      {!loading && !error && sorted.length > 0 && (
        <div className={`px-4 py-2 border-t shrink-0 text-[11px] ${
          isDark ? 'border-slate-700 text-slate-500' : 'border-slate-200 text-slate-400'
        }`}>
          {sorted.length} cohort{sorted.length !== 1 ? 's' : ''} ·{' '}
          {highPriority.length} HIGH PRIORITY ·{' '}
          {cohorts.filter(c => c.predicted_high_risk).length} model-flagged
        </div>
      )}
    </div>
  )
}
