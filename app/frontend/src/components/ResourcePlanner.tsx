import { useEffect, useState, useMemo } from 'react'
import { fetchStateOverview, type OverviewRow } from '../api/overview'
import { fetchStates } from '../api/states'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip as ReTooltip,
  ResponsiveContainer, Cell, ReferenceLine,
} from 'recharts'
import PriorityBadge from './shared/PriorityBadge'
import Card from './shared/Card'
import SectionHeader from './shared/SectionHeader'
import { PRIORITY_COLORS, type Priority } from '../theme'
import { cn } from '../utils/cn'

interface PlannerRow extends OverviewRow {
  machines_available: number
}

function exportCsv(rows: PlannerRow[], state: string) {
  const headers = ['Cancer Site', 'Rate/100K', 'Population', 'Patients', 'Needed', 'Available', 'Gap', 'Priority']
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
      .then(data => setRows(data.cancer_sites.map(r => ({ ...r, machines_available: 0 }))))
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false))
  }, [selectedState])

  const updateAvailable = (idx: number, val: number) => {
    setRows(prev => prev.map((r, i) => i === idx ? { ...r, machines_available: val } : r))
  }

  const kpis = useMemo(() => {
    const totalNeeded = rows.reduce((s, r) => s + (r.machines_needed ?? 0), 0)
    const totalAvail  = rows.reduce((s, r) => s + r.machines_available, 0)
    const deficit     = rows.reduce((s, r) => s + Math.max(0, (r.machines_needed ?? 0) - r.machines_available), 0)
    const sitesShort  = rows.filter(r => (r.machines_needed ?? 0) > r.machines_available).length
    return { totalNeeded, totalAvail, deficit, sitesShort }
  }, [rows])

  // Top 12 sites by |gap| for the deficit chart
  const deficitData = useMemo(() => {
    return [...rows]
      .map(r => ({
        name: r.cancer_site.length > 24 ? r.cancer_site.slice(0, 22) + '…' : r.cancer_site,
        fullName: r.cancer_site,
        gap: (r.machines_needed ?? 0) - r.machines_available,
        priority: r.oncogrid_priority,
      }))
      .sort((a, b) => a.gap - b.gap)   // most deficit first
      .slice(0, 14)
  }, [rows])

  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
    borderRadius: 8,
    fontSize: 11,
  }

  const selectCls = cn(
    'text-sm px-2.5 py-1.5 rounded border outline-none',
    isDark ? 'bg-slate-800 border-slate-600 text-white focus:border-slate-400'
           : 'bg-white border-slate-300 text-slate-900 focus:border-slate-500',
  )

  return (
    <div className={cn('flex flex-col h-full overflow-hidden', isDark ? 'bg-slate-950' : 'bg-slate-50')}>

      {/* Toolbar */}
      <div className={cn('px-4 py-3 border-b shrink-0 flex flex-wrap items-center gap-3', isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white')}>
        <SectionHeader theme={theme} title="Resource Planner" className="mr-2" />
        <span className={cn('text-xs uppercase tracking-wider', isDark ? 'text-slate-400' : 'text-slate-500')}>State</span>
        <select title="State" className={selectCls} value={selectedState} onChange={e => setSelectedState(e.target.value)}>
          {states.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button
          onClick={() => exportCsv(rows, selectedState)}
          disabled={rows.length === 0}
          className={cn(
            'ml-auto text-xs border px-3 py-1.5 rounded transition-colors disabled:opacity-40',
            isDark ? 'border-slate-600 text-slate-300 hover:text-white hover:border-slate-400'
                   : 'border-slate-300 text-slate-700 hover:text-slate-900 hover:border-slate-500',
          )}
        >
          Export CSV
        </button>
      </div>

      {loading && (
        <div className={cn('flex-1 flex items-center justify-center text-sm', isDark ? 'text-slate-500' : 'text-slate-600')}>
          Loading…
        </div>
      )}
      {error && <div className="px-4 mt-4 text-red-400 text-sm">{error}</div>}

      {!loading && !error && (
        <div className="flex-1 overflow-auto p-4 flex flex-col gap-4">

          {/* KPI cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
            {[
              { label: 'Total Machines Needed', value: kpis.totalNeeded.toLocaleString(), accent: false },
              { label: 'Total Available', value: kpis.totalAvail.toLocaleString(), accent: false },
              { label: 'Total Deficit', value: kpis.deficit > 0 ? `-${kpis.deficit.toLocaleString()}` : 'Surplus', accent: kpis.deficit > 0 },
              { label: 'Sites with Shortage', value: kpis.sitesShort.toLocaleString(), accent: kpis.sitesShort > 0 },
            ].map(({ label, value, accent }) => (
              <Card key={label} theme={theme} className="p-3">
                <div className={cn('text-[10px] font-bold uppercase tracking-widest', isDark ? 'text-slate-400' : 'text-slate-500')}>{label}</div>
                <div className={cn('mt-1 text-2xl font-bold tabular-nums leading-none', accent ? 'text-red-400' : (isDark ? 'text-white' : 'text-slate-900'))}>
                  {value}
                </div>
              </Card>
            ))}
          </div>

          {/* Deficit chart */}
          {deficitData.length > 0 && (
            <Card theme={theme} className="p-3 shrink-0">
              <SectionHeader
                theme={theme}
                title="Machine gap by cancer site"
                subtitle="Negative = deficit (more machines needed than available). Enter your available counts in the table below to update this chart."
              />
              <div className="mt-3">
                <ResponsiveContainer width="100%" height={Math.max(200, deficitData.length * 30)}>
                  <BarChart data={deficitData} layout="vertical" margin={{ left: 0, right: 64, top: 4, bottom: 4 }}>
                    <XAxis
                      type="number"
                      tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={170}
                      tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReTooltip
                      contentStyle={tooltipStyle}
                      labelStyle={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 600 }}
                      formatter={(v: number, _: string, entry: any) => [
                        `${v > 0 ? '+' : ''}${v.toLocaleString()} machines`,
                        entry.payload.fullName,
                      ]}
                      labelFormatter={(_: unknown, payload: any[]) => payload?.[0]?.payload?.fullName ?? ''}
                    />
                    <ReferenceLine x={0} stroke={isDark ? '#475569' : '#94a3b8'} strokeWidth={1.5} />
                    <Bar dataKey="gap" radius={[0, 4, 4, 0]} maxBarSize={20}>
                      {deficitData.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={entry.gap < 0 ? '#ef4444' : entry.gap === 0 ? (isDark ? '#475569' : '#94a3b8') : '#22c55e'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                <div className={cn('mt-2 flex items-center gap-4 text-[10px]', isDark ? 'text-slate-400' : 'text-slate-500')}>
                  <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-red-500" /> Deficit (shortage)</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-green-500" /> Surplus</span>
                </div>
              </div>
            </Card>
          )}

          {/* Editable table */}
          <Card theme={theme} className="shrink-0 overflow-hidden">
            <div className={cn('border-b px-4 py-2', isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-slate-50')}>
              <span className={cn('text-[10px] font-bold uppercase tracking-widest', isDark ? 'text-slate-400' : 'text-slate-500')}>
                All cancer sites — edit "Available" column to update gap
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className={cn('border-b', isDark ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200')}>
                  <tr>
                    {['Cancer Site', 'Rate/100K', 'Population', 'Patients', 'Needed', 'Available', 'Gap', 'Priority'].map(h => (
                      <th key={h} className={cn('px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider whitespace-nowrap', isDark ? 'text-slate-400' : 'text-slate-600')}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const gap = (row.machines_needed ?? 0) - row.machines_available
                    const isDeficit = gap < 0
                    return (
                      <tr
                        key={i}
                        className={cn(
                          'border-b transition-colors',
                          isDark ? 'border-slate-700/60 hover:bg-slate-800/50' : 'border-slate-100 hover:bg-slate-50',
                          row.oncogrid_priority === 'HIGH_PRIORITY' ? (isDark ? 'border-l-2 border-l-red-600' : 'border-l-2 border-l-red-500') : '',
                        )}
                      >
                        <td className={cn('px-3 py-2 text-xs max-w-52 truncate', isDark ? 'text-slate-200' : 'text-slate-800')}>{row.cancer_site}</td>
                        <td className={cn('px-3 py-2 text-xs text-right tabular-nums', isDark ? 'text-slate-300' : 'text-slate-700')}>
                          {row.avg_forecasted_incidence_rate?.toFixed(1) ?? '—'}
                        </td>
                        <td className={cn('px-3 py-2 text-xs text-right tabular-nums', isDark ? 'text-slate-300' : 'text-slate-700')}>
                          {row.population?.toLocaleString() ?? '—'}
                        </td>
                        <td className={cn('px-3 py-2 text-xs text-right tabular-nums', isDark ? 'text-slate-300' : 'text-slate-700')}>
                          {row.projected_patients?.toLocaleString() ?? '—'}
                        </td>
                        <td className={cn('px-3 py-2 text-xs text-right tabular-nums font-mono', isDark ? 'text-white' : 'text-slate-900')}>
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
                            className={cn(
                              'w-16 text-xs px-1.5 py-1 text-right tabular-nums rounded border focus:outline-none',
                              isDark ? 'bg-slate-800 border-slate-600 text-white focus:border-blue-500'
                                     : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500',
                            )}
                          />
                        </td>
                        <td className={cn('px-3 py-2 text-xs text-right tabular-nums font-mono font-semibold', isDeficit ? 'text-red-400' : gap > 0 ? 'text-green-400' : (isDark ? 'text-slate-500' : 'text-slate-400'))}>
                          {gap >= 0 ? `+${gap.toLocaleString()}` : gap.toLocaleString()}
                        </td>
                        <td className="px-3 py-2">
                          <PriorityBadge priority={row.oncogrid_priority} />
                        </td>
                      </tr>
                    )
                  })}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className={cn('px-3 py-8 text-center text-xs', isDark ? 'text-slate-500' : 'text-slate-500')}>
                        Select a state to load data.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
