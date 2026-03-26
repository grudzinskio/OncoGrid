import { useEffect, useState } from 'react'
import {
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Area,
  ComposedChart,
} from 'recharts'
import { fetchForecastFilters, fetchForecastSeries, type ForecastFilters, type ForecastSeries } from '../api/forecasts'

export default function ForecastView() {
  const [filters, setFilters] = useState<ForecastFilters | null>(null)
  const [selectedState, setSelectedState] = useState('')
  const [selectedSite, setSelectedSite] = useState('')
  const [selectedGender, setSelectedGender] = useState('')
  const [series, setSeries] = useState<ForecastSeries | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchForecastFilters().then(f => {
      setFilters(f)
      setSelectedState(f.states[0] ?? '')
      setSelectedSite(f.cancer_sites[0] ?? '')
      setSelectedGender(f.genders[0] ?? '')
    }).catch(console.error)
  }, [])

  useEffect(() => {
    if (!selectedState || !selectedSite || !selectedGender) return
    setLoading(true)
    setError(null)
    fetchForecastSeries(selectedState, selectedSite, selectedGender)
      .then(setSeries)
      .catch(e => { setError(String(e)); setSeries(null) })
      .finally(() => setLoading(false))
  }, [selectedState, selectedSite, selectedGender])

  const lastHistoricalYear = series?.data_points
    .filter(p => !p.is_forecast)
    .reduce((max, p) => Math.max(max, p.year), 0) ?? 0

  const chartData = series?.data_points.map(p => ({
    year: p.year,
    historical: !p.is_forecast ? p.age_adjusted_rate : undefined,
    forecast: p.is_forecast ? p.age_adjusted_rate : undefined,
    lower: p.rate_lower ?? undefined,
    upper: p.rate_upper ?? undefined,
    ci: p.is_forecast && p.rate_lower !== null && p.rate_upper !== null
      ? [p.rate_lower, p.rate_upper]
      : undefined,
  })) ?? []

  return (
    <div className="flex flex-col h-full overflow-hidden p-4 gap-4">
      {/* Selectors */}
      <div className="flex flex-wrap items-center gap-4 shrink-0">
        {[
          { label: 'State', value: selectedState, set: setSelectedState, options: filters?.states ?? [] },
          { label: 'Cancer Site', value: selectedSite, set: setSelectedSite, options: filters?.cancer_sites ?? [] },
          { label: 'Gender', value: selectedGender, set: setSelectedGender, options: filters?.genders ?? [] },
        ].map(({ label, value, set, options }) => (
          <div key={label} className="flex items-center gap-2">
            <span className="text-xs text-slate-400 uppercase tracking-wider">{label}</span>
            <select
              title={label}
              className="bg-slate-800 border border-slate-600 text-white text-sm px-2 py-1 focus:outline-none focus:border-slate-400"
              value={value}
              onChange={e => set(e.target.value)}
            >
              {options.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
        ))}
      </div>

      {/* Chart */}
      <div className="flex-1 min-h-0">
        {loading && (
          <div className="flex items-center justify-center h-full text-slate-500 text-sm">
            Loading forecast…
          </div>
        )}
        {error && !loading && (
          <div className="flex items-center justify-center h-full text-red-400 text-sm">{error}</div>
        )}
        {!loading && !error && series && (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 24, left: 0, bottom: 8 }}>
              <XAxis
                dataKey="year"
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                label={{ value: 'Rate per 100K', angle: -90, position: 'insideLeft', fill: '#64748b', fontSize: 10 }}
              />
              <Tooltip
                contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', fontSize: 11 }}
                labelStyle={{ color: '#fff' }}
                formatter={(value: number, name: string) => {
                  const labels: Record<string, string> = {
                    historical: 'Historical',
                    forecast: 'Forecast',
                    lower: 'CI Lower',
                    upper: 'CI Upper',
                  }
                  return [value?.toFixed(2), labels[name] ?? name]
                }}
              />
              {lastHistoricalYear > 0 && (
                <ReferenceLine
                  x={lastHistoricalYear}
                  stroke="#475569"
                  strokeDasharray="4 2"
                  label={{ value: 'Forecast →', fill: '#64748b', fontSize: 10, position: 'insideTopRight' }}
                />
              )}
              {/* Confidence interval shaded area */}
              <Area
                type="monotone"
                dataKey="upper"
                stroke="none"
                fill="#dc2626"
                fillOpacity={0.12}
                legendType="none"
                name="upper"
                connectNulls
              />
              <Area
                type="monotone"
                dataKey="lower"
                stroke="none"
                fill="#020617"
                fillOpacity={1}
                legendType="none"
                name="lower"
                connectNulls
              />
              {/* Historical: solid blue */}
              <Line
                type="monotone"
                dataKey="historical"
                stroke="#3b82f6"
                strokeWidth={2}
                dot={false}
                name="historical"
                connectNulls
              />
              {/* Forecast: dashed red */}
              <Line
                type="monotone"
                dataKey="forecast"
                stroke="#dc2626"
                strokeWidth={2}
                strokeDasharray="6 3"
                dot={false}
                name="forecast"
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Model badge */}
      {series && !loading && (
        <div className="flex items-center gap-4 shrink-0 border-t border-slate-700 pt-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">Model</span>
            <span className="border border-slate-600 px-2 py-0.5 text-slate-200 font-mono">
              {series.best_model}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">MAE</span>
            <span className="border border-slate-600 px-2 py-0.5 text-slate-200 font-mono">
              {series.mae.toFixed(3)}
            </span>
          </div>
          <div className="flex items-center gap-3 ml-auto">
            <span className="flex items-center gap-1 text-xs text-slate-400">
              <span className="inline-block w-6 h-0.5 bg-blue-500" />
              Historical
            </span>
            <span className="flex items-center gap-1 text-xs text-slate-400">
              <span className="inline-block w-6 border-t-2 border-dashed border-red-500" />
              Forecast
            </span>
            <span className="flex items-center gap-1 text-xs text-slate-400">
              <span className="inline-block w-4 h-3 bg-red-600 opacity-20 border border-red-600" />
              95% CI
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
