import { useEffect, useState, useMemo } from 'react'
import {
  Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  ReferenceLine, Area, ComposedChart, Legend,
} from 'recharts'
import {
  fetchForecastCompare,
  type ForecastFilters, type ForecastSeries,
} from '../api/forecasts'
import Card from './shared/Card'
import SectionHeader from './shared/SectionHeader'
import { cn } from '../utils/cn'
import { useDemoData } from '../data/DemoDataProvider'

interface ForecastViewProps {
  theme: 'dark' | 'light'
  preferredState?: string | null
  preferredCancerSite?: string | null
}

const COMPARE_COLORS = ['#3b82f6', '#f97316', '#a855f7', '#22c55e', '#ec4899']

const TREND_PALETTE = {
  Increasing: { label: '↑ Increasing', color: '#ef4444' },
  Stable:     { label: '→ Stable',     color: '#eab308' },
  Decreasing: { label: '↓ Decreasing', color: '#22c55e' },
}

function trendDirection(series: ForecastSeries): 'Increasing' | 'Stable' | 'Decreasing' {
  const hist = series.data_points.filter(p => !p.is_forecast)
  const fore = series.data_points.filter(p => p.is_forecast)
  if (!hist.length || !fore.length) return 'Stable'
  const lastHist = hist[hist.length - 1].age_adjusted_rate
  const lastFore = fore[fore.length - 1].age_adjusted_rate
  const pct = ((lastFore - lastHist) / lastHist) * 100
  if (pct > 3)  return 'Increasing'
  if (pct < -3) return 'Decreasing'
  return 'Stable'
}

function pctChange(series: ForecastSeries): number | null {
  const hist = series.data_points.filter(p => !p.is_forecast)
  const fore = series.data_points.filter(p => p.is_forecast)
  if (!hist.length || !fore.length) return null
  const last = hist[hist.length - 1].age_adjusted_rate
  const end  = fore[fore.length - 1].age_adjusted_rate
  return ((end - last) / last) * 100
}

export default function ForecastView({ theme, preferredState, preferredCancerSite }: ForecastViewProps) {
  const isDark = theme === 'dark'
  const demoData = useDemoData()
  const { defaultForecastSeries, getForecastFilters, getForecastSeries } = demoData
  const [filters, setFilters] = useState<ForecastFilters | null>(null)
  const [selectedState, setSelectedState] = useState('')
  const [selectedSite, setSelectedSite] = useState('')
  const [selectedGender, setSelectedGender] = useState('')
  const [series, setSeries] = useState<ForecastSeries | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Compare mode
  const [compareMode, setCompareMode] = useState(false)
  const [compareStates, setCompareStates] = useState<string[]>([])
  const [compareSeries, setCompareSeries] = useState<ForecastSeries[]>([])
  const [compareLoading, setCompareLoading] = useState(false)

  useEffect(() => {
    getForecastFilters().then(f => {
      setFilters(f)
      const nextState = preferredState && f.states.includes(preferredState) ? preferredState : f.states[0] ?? ''
      const nextSite = preferredCancerSite && f.cancer_sites.includes(preferredCancerSite) ? preferredCancerSite : f.cancer_sites[0] ?? ''
      const nextGender = f.genders.includes('Male and Female') ? 'Male and Female' : f.genders[0] ?? ''
      setSelectedState(nextState)
      setSelectedSite(nextSite)
      setSelectedGender(nextGender)
    }).catch(console.error)
  }, [getForecastFilters, preferredCancerSite, preferredState])

  useEffect(() => {
    if (!filters) return
    if (preferredState && filters.states.includes(preferredState)) {
      setSelectedState(preferredState)
    }
    if (preferredCancerSite && filters.cancer_sites.includes(preferredCancerSite)) {
      setSelectedSite(preferredCancerSite)
    }
  }, [filters, preferredCancerSite, preferredState])

  useEffect(() => {
    if (!defaultForecastSeries || series) return
    const s = defaultForecastSeries
    setSeries(s)
    setSelectedState(prev => prev || s.state)
    setSelectedSite(prev => prev || s.cancer_site)
    setSelectedGender(prev => prev || s.gender)
  }, [defaultForecastSeries, series])

  // Single-state fetch
  useEffect(() => {
    if (!selectedState || !selectedSite || !selectedGender || compareMode) return
    setLoading(true)
    setError(null)
    getForecastSeries(selectedState, selectedSite, selectedGender)
      .then(setSeries)
      .catch(e => { setError(String(e)); setSeries(null) })
      .finally(() => setLoading(false))
  }, [compareMode, getForecastSeries, selectedGender, selectedSite, selectedState])

  // Compare fetch
  useEffect(() => {
    if (!compareMode || compareStates.length < 2 || !selectedSite || !selectedGender) return
    setCompareLoading(true)
    fetchForecastCompare(compareStates, selectedSite, selectedGender)
      .then(setCompareSeries)
      .catch(console.error)
      .finally(() => setCompareLoading(false))
  }, [compareMode, compareStates, selectedSite, selectedGender])

  const lastHistoricalYear = series?.data_points
    .filter(p => !p.is_forecast)
    .reduce((max, p) => Math.max(max, p.year), 0) ?? 0

  const chartData = series?.data_points.map(p => ({
    year: p.year,
    historical: !p.is_forecast ? p.age_adjusted_rate : undefined,
    forecast: p.is_forecast || p.year === lastHistoricalYear ? p.age_adjusted_rate : undefined,
    upper: p.is_forecast && p.rate_upper != null ? p.rate_upper : undefined,
    lower: p.is_forecast && p.rate_lower != null ? p.rate_lower : undefined,
  })) ?? []

  // Compare chart: merge all series into year-keyed rows
  const compareChartData = useMemo(() => {
    if (!compareSeries.length) return []
    const years = new Set<number>()
    compareSeries.forEach(s => s.data_points.forEach(p => years.add(p.year)))
    return [...years].sort().map(year => {
      const row: Record<string, number | undefined> = { year }
      compareSeries.forEach(s => {
        const pt = s.data_points.find(p => p.year === year)
        if (pt) row[s.state] = pt.age_adjusted_rate
      })
      return row
    })
  }, [compareSeries])

  const trend = series ? trendDirection(series) : null
  const change = series ? pctChange(series) : null
  const historicalPoints = series?.data_points.filter(p => !p.is_forecast) ?? []
  const forecastPoints = series?.data_points.filter(p => p.is_forecast) ?? []
  const currentRate = historicalPoints[historicalPoints.length - 1]?.age_adjusted_rate ?? null
  const forecastEnd = forecastPoints[forecastPoints.length - 1]?.age_adjusted_rate ?? null
  const yDomain = useMemo(() => {
    if (!series) return ['auto', 'auto'] as [number | 'auto', number | 'auto']
    const values = series.data_points
      .map(p => p.age_adjusted_rate)
      .filter((v): v is number => Number.isFinite(v))
    if (!values.length) return ['auto', 'auto'] as [number | 'auto', number | 'auto']
    const min = Math.min(...values)
    const max = Math.max(...values)
    const spread = Math.max(max - min, 1)
    return [
      Math.max(0, Math.floor((min - spread * 0.18) * 10) / 10),
      Math.ceil((max + spread * 0.18) * 10) / 10,
    ] as [number, number]
  }, [series])

  const tooltipStyle = {
    backgroundColor: isDark ? '#1e293b' : '#ffffff',
    border: isDark ? '1px solid #334155' : '1px solid #cbd5e1',
    color: isDark ? '#e2e8f0' : '#0f172a',
    borderRadius: 8,
    fontSize: 11,
  }

  const selectCls = cn(
    'text-sm px-2.5 py-1.5 rounded border outline-none transition-colors',
    isDark
      ? 'bg-slate-800 border-slate-600 text-white focus:border-slate-400'
      : 'bg-white border-slate-300 text-slate-900 focus:border-slate-500',
  )

  return (
    <div className={cn('flex flex-col h-full overflow-hidden', isDark ? 'bg-slate-950' : 'bg-slate-50')}>

      {/* Header toolbar */}
      <div className={cn('px-4 py-3 border-b shrink-0 flex flex-wrap items-center gap-3', isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white')}>
        <SectionHeader theme={theme} title="Forecast Explorer" className="mr-2" />

        {[
          { label: 'Cancer Site', value: selectedSite, set: setSelectedSite, options: filters?.cancer_sites ?? [] },
          { label: 'Gender', value: selectedGender, set: setSelectedGender, options: filters?.genders ?? [] },
        ].map(({ label, value, set, options }) => (
          <div key={label} className="flex items-center gap-2">
            <span className={cn('text-xs uppercase tracking-wider', isDark ? 'text-slate-400' : 'text-slate-500')}>{label}</span>
            <select title={label} className={selectCls} value={value} onChange={e => set(e.target.value)}>
              {options.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
        ))}

        {/* Compare mode toggle */}
        <button
          onClick={() => { setCompareMode(m => !m); setCompareSeries([]) }}
          className={cn(
            'ml-auto text-xs px-3 py-1.5 rounded border transition-colors',
            compareMode
              ? (isDark ? 'border-blue-500 bg-blue-600 text-white' : 'border-blue-500 bg-blue-600 text-white')
              : (isDark ? 'border-slate-600 text-slate-300 hover:border-slate-400 hover:bg-slate-800' : 'border-slate-300 text-slate-700 hover:border-slate-400 hover:bg-slate-100'),
          )}
        >
          {compareMode ? '✕ Exit Compare' : '⊕ Compare States'}
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-auto p-4 flex flex-col gap-4">

        {/* Single-state mode: state selector + insight KPIs */}
        {!compareMode && (
          <>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <span className={cn('text-xs uppercase tracking-wider', isDark ? 'text-slate-400' : 'text-slate-500')}>State</span>
              <select title="State" className={selectCls} value={selectedState} onChange={e => setSelectedState(e.target.value)}>
                {(filters?.states ?? []).map(o => <option key={o} value={o}>{o}</option>)}
              </select>

              {/* Trend + cluster badges */}
              {series && !loading && trend && (
                <span
                  className="text-xs font-bold px-2.5 py-1 rounded border"
                  style={{
                    color: TREND_PALETTE[trend].color,
                    borderColor: TREND_PALETTE[trend].color + '60',
                    backgroundColor: TREND_PALETTE[trend].color + '18',
                  }}
                >
                  {TREND_PALETTE[trend].label}
                </span>
              )}
              {series?.cluster_id != null && (
                <span className={cn('text-xs px-2.5 py-1 rounded border font-mono', isDark ? 'border-slate-600 text-slate-300' : 'border-slate-300 text-slate-600')}>
                  Cluster {series.cluster_id}
                </span>
              )}
            </div>

            {/* KPI insight cards */}
            {series && !loading && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
                <Card theme={theme} className="p-3">
                  <div className={cn('text-[10px] font-bold uppercase tracking-widest', isDark ? 'text-slate-400' : 'text-slate-500')}>Current Rate</div>
                  <div className={cn('mt-1 text-2xl font-bold tabular-nums', isDark ? 'text-white' : 'text-slate-900')}>
                    {currentRate != null ? currentRate.toFixed(1) : '—'}
                  </div>
                  <div className={cn('text-[11px] mt-1', isDark ? 'text-slate-400' : 'text-slate-500')}>per 100K (last historical year)</div>
                </Card>
                <Card theme={theme} className="p-3">
                  <div className={cn('text-[10px] font-bold uppercase tracking-widest', isDark ? 'text-slate-400' : 'text-slate-500')}>Forecast End Rate</div>
                  <div className={cn('mt-1 text-2xl font-bold tabular-nums', isDark ? 'text-white' : 'text-slate-900')}>
                    {forecastEnd != null ? forecastEnd.toFixed(1) : '—'}
                  </div>
                  <div className={cn('text-[11px] mt-1', isDark ? 'text-slate-400' : 'text-slate-500')}>per 100K (5-year horizon)</div>
                </Card>
                <Card theme={theme} className={cn('p-3', change != null && Math.abs(change) > 3 ? (isDark ? 'border-red-800/60' : 'border-red-300') : '')}>
                  <div className={cn('text-[10px] font-bold uppercase tracking-widest', isDark ? 'text-slate-400' : 'text-slate-500')}>Projected Change</div>
                  <div className={cn('mt-1 text-2xl font-bold tabular-nums', change != null && change > 3 ? 'text-red-400' : change != null && change < -3 ? 'text-green-400' : (isDark ? 'text-white' : 'text-slate-900'))}>
                    {change != null ? `${change > 0 ? '+' : ''}${change.toFixed(1)}%` : '—'}
                  </div>
                  <div className={cn('text-[11px] mt-1', isDark ? 'text-slate-400' : 'text-slate-500')}>over forecast horizon</div>
                </Card>
              </div>
            )}
          </>
        )}

        {/* Compare mode: state multi-picker */}
        {compareMode && (
          <Card theme={theme} className="p-3 shrink-0">
            <SectionHeader theme={theme} title="Select up to 5 states to compare" subtitle="All states will use the same cancer site and gender filter above." />
            <div className="mt-3 flex flex-wrap gap-2">
              {(filters?.states ?? []).map(s => {
                const active = compareStates.includes(s)
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setCompareStates(prev =>
                      active ? prev.filter(x => x !== s)
                             : prev.length < 5 ? [...prev, s] : prev
                    )}
                    className={cn(
                      'text-xs px-2.5 py-1 rounded border transition-colors',
                      active
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : (isDark ? 'border-slate-600 text-slate-300 hover:border-slate-400' : 'border-slate-300 text-slate-600 hover:border-slate-400'),
                    )}
                  >
                    {s}
                  </button>
                )
              })}
            </div>
            {compareStates.length > 0 && (
              <div className={cn('mt-2 text-xs', isDark ? 'text-slate-400' : 'text-slate-500')}>
                Selected: {compareStates.join(', ')}
              </div>
            )}
          </Card>
        )}

        {/* Chart */}
        <Card theme={theme} className="flex-1 min-h-0 p-3 flex flex-col">
          <div className="flex-1 min-h-0" style={{ minHeight: 280 }}>
            {(loading || compareLoading) && (
              <div className="flex items-center justify-center h-full text-slate-500 text-sm">
                Loading forecast…
              </div>
            )}
            {error && !loading && (
              <div className="flex items-center justify-center h-full text-red-400 text-sm">{error}</div>
            )}

            {/* Single-state chart */}
            {!compareMode && !loading && !error && series && (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 8, right: 24, left: 0, bottom: 8 }}>
                  <XAxis dataKey="year" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis
                    domain={yDomain}
                    allowDataOverflow={false}
                    tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }}
                    axisLine={false} tickLine={false}
                    label={{ value: 'Rate / 100K', angle: -90, position: 'insideLeft', fill: isDark ? '#64748b' : '#94a3b8', fontSize: 10 }}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    itemStyle={{ color: isDark ? '#e2e8f0' : '#0f172a' }}
                    labelStyle={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 600 }}
                    formatter={(value: number, name: string) => {
                      const labels: Record<string, string> = {
                        historical: 'Historical', forecast: 'Forecast',
                        upper: '95% CI upper', lower: '95% CI lower',
                      }
                      return [value?.toFixed(2), labels[name] ?? name]
                    }}
                  />
                  {lastHistoricalYear > 0 && (
                    <ReferenceLine
                      x={lastHistoricalYear}
                      stroke={isDark ? '#475569' : '#94a3b8'}
                      strokeDasharray="4 2"
                      label={{ value: `${lastHistoricalYear} → Forecast`, fill: isDark ? '#64748b' : '#475569', fontSize: 9, position: 'insideTopRight' }}
                    />
                  )}
                  <Area type="monotone" dataKey="upper" stroke="none" fill="#dc2626" fillOpacity={0.1} legendType="none" name="upper" connectNulls />
                  <Area type="monotone" dataKey="lower" stroke="none" fill={isDark ? '#020617' : '#f8fafc'} fillOpacity={1} legendType="none" name="lower" connectNulls />
                  <Line type="monotone" dataKey="historical" stroke="#3b82f6" strokeWidth={2.5} dot={false} name="historical" connectNulls />
                  <Line type="monotone" dataKey="forecast" stroke="#dc2626" strokeWidth={2.5} strokeDasharray="6 3" dot={false} name="forecast" connectNulls />
                </ComposedChart>
              </ResponsiveContainer>
            )}

            {/* Compare chart */}
            {compareMode && !compareLoading && compareSeries.length > 0 && (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={compareChartData} margin={{ top: 8, right: 24, left: 0, bottom: 8 }}>
                  <XAxis dataKey="year" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#475569' }}
                    axisLine={false} tickLine={false}
                    label={{ value: 'Rate / 100K', angle: -90, position: 'insideLeft', fill: isDark ? '#64748b' : '#94a3b8', fontSize: 10 }}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    itemStyle={{ color: isDark ? '#e2e8f0' : '#0f172a' }}
                    labelStyle={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 600 }}
                    formatter={(v: number, name: string) => [v.toFixed(2), name]}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 11, color: isDark ? '#94a3b8' : '#475569' }}
                  />
                  {compareSeries.map((s, i) => (
                    <Line
                      key={s.state}
                      type="monotone"
                      dataKey={s.state}
                      stroke={COMPARE_COLORS[i % COMPARE_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                    />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            )}

            {compareMode && compareStates.length < 2 && (
              <div className="flex items-center justify-center h-full text-slate-500 text-sm">
                Select at least 2 states above to compare forecasts.
              </div>
            )}
          </div>

          {/* Legend / model badge row */}
          {!compareMode && series && !loading && (
            <div className={cn('flex items-center gap-4 shrink-0 border-t pt-3 mt-3 flex-wrap', isDark ? 'border-slate-800' : 'border-slate-200')}>
              <div className="flex items-center gap-2 text-xs">
                <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>Model</span>
                <span className={cn('border px-2 py-0.5 font-mono rounded', isDark ? 'border-slate-600 text-slate-200' : 'border-slate-300 text-slate-800')}>
                  {series.best_model}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>MAE</span>
                <span className={cn('border px-2 py-0.5 font-mono rounded', isDark ? 'border-slate-600 text-slate-200' : 'border-slate-300 text-slate-800')}>
                  {series.mae.toFixed(3)}
                </span>
              </div>
              <div className="flex items-center gap-3 ml-auto">
                <span className={cn('flex items-center gap-1 text-xs', isDark ? 'text-slate-400' : 'text-slate-600')}>
                  <span className="inline-block w-6 h-0.5 bg-blue-500 rounded" /> Historical
                </span>
                <span className={cn('flex items-center gap-1 text-xs', isDark ? 'text-slate-400' : 'text-slate-600')}>
                  <span className="inline-block w-6 border-t-2 border-dashed border-red-500" /> Forecast
                </span>
                <span className={cn('flex items-center gap-1 text-xs', isDark ? 'text-slate-400' : 'text-slate-600')}>
                  <span className="inline-block w-4 h-3 bg-red-600 opacity-20 border border-red-600 rounded-sm" /> 95% CI
                </span>
              </div>
            </div>
          )}

          {compareMode && compareSeries.length > 0 && !compareLoading && (
            <div className={cn('mt-3 pt-3 border-t shrink-0 grid grid-cols-2 sm:grid-cols-3 gap-2', isDark ? 'border-slate-800' : 'border-slate-200')}>
              {compareSeries.map((s, i) => {
                const t = trendDirection(s)
                const c = pctChange(s)
                return (
                  <div key={s.state} className={cn('rounded-lg border p-2', isDark ? 'border-slate-800 bg-slate-900/40' : 'border-slate-200 bg-white')}>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: COMPARE_COLORS[i % COMPARE_COLORS.length] }} />
                      <span className={cn('text-xs font-semibold', isDark ? 'text-white' : 'text-slate-900')}>{s.state}</span>
                    </div>
                    <div className={cn('text-[11px] mt-1 font-mono', TREND_PALETTE[t].color === '#ef4444' ? 'text-red-400' : TREND_PALETTE[t].color === '#22c55e' ? 'text-green-400' : (isDark ? 'text-yellow-400' : 'text-yellow-600'))}>
                      {TREND_PALETTE[t].label} {c != null ? `(${c > 0 ? '+' : ''}${c.toFixed(1)}%)` : ''}
                    </div>
                    <div className={cn('text-[10px] mt-0.5', isDark ? 'text-slate-500' : 'text-slate-500')}>
                      {s.best_model} · MAE {s.mae.toFixed(2)}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
