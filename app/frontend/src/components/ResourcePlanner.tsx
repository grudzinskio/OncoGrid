import { useEffect, useState } from 'react'
import { fetchStateOverview, type OverviewRow } from '../api/overview'
import { fetchStates } from '../api/states'
import PriorityBadge from './shared/PriorityBadge'

interface PlannerRow extends OverviewRow {
  machines_available: number
}

function exportCsv(rows: PlannerRow[], state: string) {
  const headers = [
    'Cancer Site',
    'Forecasted Rate (per 100K)',
    'Population',
    'Projected Patients',
    'Machines Needed',
    'Machines Available',
    'Gap',
    'Priority',
  ]
  const lines = rows.map(r => {
    const gap = (r.machines_needed ?? 0) - r.machines_available
    return [
      `"${r.cancer_site}"`,
      r.avg_forecasted_incidence_rate ?? '',
      r.population ?? '',
      r.projected_patients ?? '',
      r.machines_needed ?? '',
      r.machines_available,
      gap,
      r.oncogrid_priority,
    ].join(',')
  })
  const csv = [headers.join(','), ...lines].join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `oncogrid-planner-${state.replace(/\s+/g, '_')}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

interface ResourcePlannerProps {
  theme: 'dark' | 'light'
}

export default function ResourcePlanner({ theme }: ResourcePlannerProps) {
  const isDark = theme === 'dark'
  const [states, setStates] = useState<string[]>([])
  const [selectedState, setSelectedState] = useState('')
  const [rows, setRows] = useState<PlannerRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchStates().then(d => {
      setStates(d.states)
      if (d.states.length > 0) setSelectedState(d.states[0])
    }).catch(console.error)
  }, [])

  useEffect(() => {
    if (!selectedState) return
    setLoading(true)
    setError(null)
    fetchStateOverview(selectedState)
      .then(data => {
        setRows(data.cancer_sites.map(r => ({ ...r, machines_available: 0 })))
      })
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false))
  }, [selectedState])

  const updateAvailable = (idx: number, val: number) => {
    setRows(prev => prev.map((r, i) => i === idx ? { ...r, machines_available: val } : r))
  }

  return (
    <div className="flex flex-col h-full overflow-hidden p-4 gap-4">
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <span className={`text-xs uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>State</span>
          <select
            title="State"
            className={`text-sm px-2 py-1 focus:outline-none ${
              isDark
                ? 'bg-slate-800 border border-slate-600 text-white focus:border-slate-400'
                : 'bg-white border border-slate-300 text-slate-900 focus:border-slate-500'
            }`}
            value={selectedState}
            onChange={e => setSelectedState(e.target.value)}
          >
            {states.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <button
          onClick={() => exportCsv(rows, selectedState)}
          disabled={rows.length === 0}
          className={`text-xs border px-3 py-1.5 transition-colors disabled:opacity-40 ${
            isDark
              ? 'border-slate-600 text-slate-300 hover:text-white hover:border-slate-400'
              : 'border-slate-300 text-slate-700 hover:text-slate-900 hover:border-slate-500'
          }`}
        >
          Export CSV
        </button>
      </div>

      {loading && (
        <div className={`flex-1 flex items-center justify-center text-sm ${isDark ? 'text-slate-500' : 'text-slate-600'}`}>
          Loading…
        </div>
      )}
      {error && <div className="text-red-400 text-sm">{error}</div>}

      {!loading && !error && (
        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className={`sticky top-0 border-b ${isDark ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
              <tr>
                <th className={`px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Cancer Site</th>
                <th className={`px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Rate/100K</th>
                <th className={`px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Population</th>
                <th className={`px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Patients</th>
                <th className={`px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Needed</th>
                <th className={`px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Available</th>
                <th className={`px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Gap</th>
                <th className={`px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Priority</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const gap = (row.machines_needed ?? 0) - row.machines_available
                return (
                  <tr key={i} className={`border-b ${isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-50'}`}>
                    <td className={`px-3 py-2 text-xs max-w-48 truncate ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{row.cancer_site}</td>
                    <td className={`px-3 py-2 text-xs text-right tabular-nums ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {row.avg_forecasted_incidence_rate?.toFixed(1) ?? '—'}
                    </td>
                    <td className={`px-3 py-2 text-xs text-right tabular-nums ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {row.population?.toLocaleString() ?? '—'}
                    </td>
                    <td className={`px-3 py-2 text-xs text-right tabular-nums ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {row.projected_patients?.toLocaleString() ?? '—'}
                    </td>
                    <td className={`px-3 py-2 text-xs text-right tabular-nums ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {row.machines_needed?.toLocaleString() ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        min={0}
                        title={`Machines available for ${row.cancer_site}`}
                        placeholder="0"
                        value={row.machines_available}
                        onChange={e => updateAvailable(i, parseInt(e.target.value) || 0)}
                        className={`w-16 text-xs px-1 py-0.5 text-right tabular-nums focus:outline-none ${
                          isDark
                            ? 'bg-slate-800 border border-slate-600 text-white focus:border-slate-400'
                            : 'bg-white border border-slate-300 text-slate-900 focus:border-slate-500'
                        }`}
                      />
                    </td>
                    <td className={`px-3 py-2 text-xs text-right tabular-nums font-mono ${gap < 0 ? 'text-red-400' : 'text-green-400'}`}>
                      {gap >= 0 ? '+' : ''}{gap.toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      <PriorityBadge priority={row.oncogrid_priority} />
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className={`px-3 py-8 text-center text-xs ${isDark ? 'text-slate-500' : 'text-slate-600'}`}>
                    Select a state to load data.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
