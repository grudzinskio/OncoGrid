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

export default function ResourcePlanner() {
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
          <span className="text-xs text-slate-400 uppercase tracking-wider">State</span>
          <select
            title="State"
            className="bg-slate-800 border border-slate-600 text-white text-sm px-2 py-1 focus:outline-none focus:border-slate-400"
            value={selectedState}
            onChange={e => setSelectedState(e.target.value)}
          >
            {states.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <button
          onClick={() => exportCsv(rows, selectedState)}
          disabled={rows.length === 0}
          className="text-xs border border-slate-600 px-3 py-1.5 text-slate-300 hover:text-white hover:border-slate-400 transition-colors disabled:opacity-40"
        >
          Export CSV
        </button>
      </div>

      {loading && (
        <div className="flex-1 flex items-center justify-center text-slate-500 text-sm">
          Loading…
        </div>
      )}
      {error && <div className="text-red-400 text-sm">{error}</div>}

      {!loading && !error && (
        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-900 border-b border-slate-700">
              <tr>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Cancer Site</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-400 uppercase tracking-wider">Rate/100K</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-400 uppercase tracking-wider">Population</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-400 uppercase tracking-wider">Patients</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-400 uppercase tracking-wider">Needed</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-400 uppercase tracking-wider">Available</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-400 uppercase tracking-wider">Gap</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider">Priority</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const gap = (row.machines_needed ?? 0) - row.machines_available
                return (
                  <tr key={i} className="border-b border-slate-700 hover:bg-slate-800">
                    <td className="px-3 py-2 text-xs text-slate-200 max-w-48 truncate">{row.cancer_site}</td>
                    <td className="px-3 py-2 text-xs text-slate-300 text-right tabular-nums">
                      {row.avg_forecasted_incidence_rate?.toFixed(1) ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-300 text-right tabular-nums">
                      {row.population?.toLocaleString() ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-300 text-right tabular-nums">
                      {row.projected_patients?.toLocaleString() ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-300 text-right tabular-nums">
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
                        className="w-16 bg-slate-800 border border-slate-600 text-white text-xs px-1 py-0.5 text-right tabular-nums focus:outline-none focus:border-slate-400"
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
                  <td colSpan={8} className="px-3 py-8 text-center text-slate-500 text-xs">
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
