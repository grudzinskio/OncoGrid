import { useEffect, useState, useMemo, useCallback } from 'react'
import { type OverviewRow } from '../api/overview'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip as ReTooltip,
  ResponsiveContainer, Cell, ReferenceLine,
} from 'recharts'
import PriorityBadge from './shared/PriorityBadge'
import Card from './shared/Card'
import SectionHeader from './shared/SectionHeader'
import { cn } from '../utils/cn'
import {
  type AllocatedSite,
  type FacilityLocation,
  type AllocationResponse,
} from '../api/simulations'
import { useDemoData } from '../data/DemoDataProvider'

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
  onSimulationResult?: (sites: AllocatedSite[], facilities: FacilityLocation[], result?: AllocationResponse) => void
  preferredState?: string | null
}

export default function ResourcePlanner({ theme, onSimulationResult, preferredState }: ResourcePlannerProps) {
  const isDark = theme === 'dark'
  const {
    defaultAllocation,
    getStateOverview,
    rerunAllocation,
    states: cachedStates,
  } = useDemoData()
  const [states, setStates] = useState<string[]>([])
  const [selectedState, setSelectedState] = useState('')
  const [rows, setRows] = useState<PlannerRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // ── What-If Simulator state ──────────────────────────────────────────────
  // Defaults match the pre-run in App.tsx so the results table is in sync
  // with the map dots that appear on first load.
  const [simWVol,  setSimWVol]  = useState(0.33)
  const [simWDisp, setSimWDisp] = useState(0.33)
  const [simWDist, setSimWDist] = useState(0.34)
  const [simNSites, setSimNSites] = useState(48)
  const [simMachines, setSimMachines] = useState(300)
  const [simLoading, setSimLoading] = useState(false)
  const [simError,   setSimError]   = useState<string | null>(null)
  const [simResults, setSimResults] = useState<AllocationResponse | null>(null)

  // Pre-populate the results table to match the map dots already rendered
  // by the App.tsx mount effect (same default parameters).
  useEffect(() => {
    if (!defaultAllocation) return
    setSimResults(defaultAllocation)
    onSimulationResult?.(defaultAllocation.sites, defaultAllocation.facilities, defaultAllocation)
  }, [defaultAllocation, onSimulationResult])

  const runSimulation = useCallback(async () => {
    setSimLoading(true)
    setSimError(null)
    try {
      const result = await rerunAllocation({
        w_vol: simWVol,
        w_disp: simWDisp,
        w_dist: simWDist,
        n_sites: simNSites,
        total_machines: simMachines,
      })
      setSimResults(result)
      onSimulationResult?.(result.sites, result.facilities, result)
    } catch (e) {
      setSimError(String(e))
    } finally {
      setSimLoading(false)
    }
  }, [rerunAllocation, simWVol, simWDisp, simWDist, simNSites, simMachines, onSimulationResult])

  useEffect(() => {
    setStates(cachedStates)
    if (!selectedState && cachedStates.length > 0) setSelectedState(cachedStates[0])
  }, [cachedStates, selectedState])

  useEffect(() => {
    if (preferredState && states.includes(preferredState)) {
      setSelectedState(preferredState)
    }
  }, [preferredState, states])

  useEffect(() => {
    if (!selectedState) return
    setLoading(true)
    setError(null)
    getStateOverview(selectedState)
      .then(data => setRows(data.cancer_sites.map(r => ({ ...r, machines_available: 0 }))))
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false))
  }, [getStateOverview, selectedState])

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
    color: isDark ? '#e2e8f0' : '#0f172a',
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
                      itemStyle={{ color: isDark ? '#e2e8f0' : '#0f172a' }}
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

          {/* ── What-If Intervention Simulator ─────────────────────────────── */}
          <Card theme={theme} className="shrink-0 overflow-hidden">
            <div className={cn('border-b px-4 py-3', isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-slate-50')}>
              <SectionHeader
                theme={theme}
                title="What-If Intervention Simulator"
                subtitle="Each state receives machines proportional to its model-computed cancer burden (incidence rate × population ÷ 3,000) — the same figure shown in the table above. Weights control where within each state machines land: prioritize CDC SVI vulnerability (Z Disp), distance from existing oncology facilities (Z Dist), or forecast volume (Z Vol)."
              />
            </div>

            <div className="p-4 flex flex-col gap-5">
              {/* Weight sliders */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {([
                  { key: 'w_vol',  label: 'Volume Weight',    subtitle: 'Z_vol — macro forecast burden', value: simWVol,  set: setSimWVol  },
                  { key: 'w_disp', label: 'Disparity Weight', subtitle: 'Z_disp — GBC micro risk score',  value: simWDisp, set: setSimWDisp },
                  { key: 'w_dist', label: 'Distance Weight',  subtitle: 'Z_dist — far from facilities',   value: simWDist, set: setSimWDist },
                ] as const).map(({ key, label, subtitle, value, set }) => (
                  <div key={key} className={cn('rounded-lg p-3 border', isDark ? 'border-slate-700 bg-slate-800/50' : 'border-slate-200 bg-white')}>
                    <div className="flex justify-between items-baseline mb-1">
                      <span className={cn('text-xs font-semibold', isDark ? 'text-slate-200' : 'text-slate-700')}>{label}</span>
                      <span className={cn('text-sm font-bold tabular-nums font-mono', isDark ? 'text-white' : 'text-slate-900')}>{Math.round(value * 100)}%</span>
                    </div>
                    <div className={cn('text-[10px] mb-2', isDark ? 'text-slate-400' : 'text-slate-500')}>{subtitle}</div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={value}
                      title={label}
                      onChange={e => set(parseFloat(e.target.value))}
                      className="w-full accent-blue-500 h-1.5 cursor-pointer"
                    />
                    <div className={cn('flex justify-between text-[9px] mt-0.5', isDark ? 'text-slate-500' : 'text-slate-400')}>
                      <span>0%</span><span>50%</span><span>100%</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Inputs row */}
              <div className="flex flex-wrap items-end gap-4">
                <div>
                  <label className={cn('block text-[10px] font-bold uppercase tracking-wider mb-1', isDark ? 'text-slate-400' : 'text-slate-500')}>
                    Top N States
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={51}
                    title="Number of top states to return"
                    value={simNSites}
                    onChange={e => setSimNSites(Math.max(1, parseInt(e.target.value) || 1))}
                    className={cn(
                      'w-20 text-sm px-2 py-1.5 rounded border focus:outline-none tabular-nums',
                      isDark ? 'bg-slate-800 border-slate-600 text-white focus:border-blue-500'
                             : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500',
                    )}
                  />
                </div>
                <div>
                  <label className={cn('block text-[10px] font-bold uppercase tracking-wider mb-1', isDark ? 'text-slate-400' : 'text-slate-500')}>
                    Total Machines to Allocate
                  </label>
                  <input
                    type="number"
                    min={1}
                    title="Total machines to distribute across selected states"
                    value={simMachines}
                    onChange={e => setSimMachines(Math.max(1, parseInt(e.target.value) || 1))}
                    className={cn(
                      'w-28 text-sm px-2 py-1.5 rounded border focus:outline-none tabular-nums',
                      isDark ? 'bg-slate-800 border-slate-600 text-white focus:border-blue-500'
                             : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500',
                    )}
                  />
                </div>
                <button
                  onClick={runSimulation}
                  disabled={simLoading}
                  className={cn(
                    'px-5 py-2 rounded text-sm font-semibold transition-colors disabled:opacity-50',
                    isDark
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-blue-600 hover:bg-blue-700 text-white',
                  )}
                >
                  {simLoading ? 'Running…' : 'Run Simulation'}
                </button>
                {simResults && !simLoading && (
                  <span className={cn('text-xs', isDark ? 'text-green-400' : 'text-green-600')}>
                    {simResults.sites.length} sites across {new Set(simResults.sites.map(s => s.state)).size} states — map updated
                  </span>
                )}
              </div>

              {simError && (
                <div className="text-red-400 text-xs px-1">{simError}</div>
              )}

              {/* Results table */}
              {simResults && simResults.sites.length > 0 && (
                <div className={cn('rounded-lg overflow-hidden border', isDark ? 'border-slate-700' : 'border-slate-200')}>
                  <div className={cn('px-3 py-2 border-b', isDark ? 'border-slate-700 bg-slate-900/70' : 'border-slate-200 bg-slate-50')}>
                    <span className={cn('text-[10px] font-bold uppercase tracking-widest', isDark ? 'text-slate-400' : 'text-slate-500')}>
                      Allocation results — Score = ({Math.round(simWVol * 100)}% Vol) + ({Math.round(simWDisp * 100)}% Disp) + ({Math.round(simWDist * 100)}% Dist)
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className={cn('border-b', isDark ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200')}>
                        <tr>
                          {['Rank', 'State', 'Census Tract', 'Score', 'Z Vol', 'Z Disp (SVI)', 'Z Dist', 'Nearest Facility km'].map(h => (
                            <th key={h} className={cn('px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider whitespace-nowrap', isDark ? 'text-slate-400' : 'text-slate-600')}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {simResults.sites.map((site, i) => (
                          <tr key={i} className={cn('border-b transition-colors', isDark ? 'border-slate-700/60 hover:bg-slate-800/50' : 'border-slate-100 hover:bg-slate-50')}>
                            <td className={cn('px-3 py-2 text-xs font-mono font-bold', isDark ? 'text-slate-400' : 'text-slate-500')}>#{i + 1}</td>
                            <td className={cn('px-3 py-2 text-xs font-semibold whitespace-nowrap', isDark ? 'text-white' : 'text-slate-900')}>{site.state}</td>
                            <td className={cn('px-3 py-2 text-xs max-w-56 truncate', isDark ? 'text-slate-300' : 'text-slate-700')} title={site.city ?? undefined}>{site.city ?? '—'}</td>
                            <td className={cn('px-3 py-2 text-xs tabular-nums font-mono', isDark ? 'text-amber-300' : 'text-amber-600')}>{site.score.toFixed(3)}</td>
                            <td className={cn('px-3 py-2 text-xs tabular-nums font-mono', isDark ? 'text-sky-300' : 'text-sky-700')}>{(site.z_vol * 100).toFixed(0)}%</td>
                            <td className={cn('px-3 py-2 text-xs tabular-nums font-mono', isDark ? 'text-purple-300' : 'text-purple-700')}>{(site.z_disp * 100).toFixed(0)}%</td>
                            <td className={cn('px-3 py-2 text-xs tabular-nums font-mono', isDark ? 'text-green-300' : 'text-green-700')}>{(site.z_dist * 100).toFixed(0)}%</td>
                            <td className={cn('px-3 py-2 text-xs tabular-nums font-mono', isDark ? 'text-slate-300' : 'text-slate-600')}>
                              {site.nearest_facility_dist_km != null ? `${site.nearest_facility_dist_km.toFixed(0)} km` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className={cn('border-t', isDark ? 'border-slate-600 bg-slate-900/60' : 'border-slate-200 bg-slate-50')}>
                          <td colSpan={8} className={cn('px-3 py-2 text-xs font-bold text-right tabular-nums', isDark ? 'text-slate-400' : 'text-slate-600')}>
                            {simResults.sites.length} sites · {new Set(simResults.sites.map(s => s.state)).size} states · 1 machine each
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <div className={cn('px-3 py-2 text-[10px] border-t', isDark ? 'border-slate-700 text-slate-500' : 'border-slate-200 text-slate-500')}>
                    Each row is one machine. Machines are first divided across states by score proportion, then each state's allocation is placed at its highest-need census tracts (≥25 km apart). Switch to the Map view to see all sites.
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
