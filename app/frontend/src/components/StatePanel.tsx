import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import KpiCard from './shared/KpiCard'
import PriorityBadge from './shared/PriorityBadge'
import { PRIORITY_COLORS, type Priority } from '../theme'
import type { OverviewResponse, OverviewRow } from '../api/overview'

interface StatePanelProps {
  overview: OverviewResponse
  onCancerSiteClick: (cancerSite: string) => void
  theme: 'dark' | 'light'
}

export default function StatePanel({ overview, onCancerSiteClick, theme }: StatePanelProps) {
  const isDark = theme === 'dark'
  const top8 = [...overview.cancer_sites]
    .filter(r => r.machines_needed !== null)
    .sort((a, b) => (b.machines_needed ?? 0) - (a.machines_needed ?? 0))
    .slice(0, 8)

  const chartData = top8.map(r => ({
    name: r.cancer_site.length > 22 ? r.cancer_site.slice(0, 20) + '…' : r.cancer_site,
    fullName: r.cancer_site,
    value: r.machines_needed ?? 0,
    priority: r.oncogrid_priority,
  }))

  return (
    <div className="p-3 flex flex-col gap-4">
      <div>
        <h2 className={`font-bold text-base mb-3 ${isDark ? 'text-white' : 'text-slate-900'}`}>{overview.state}</h2>
        <div className="grid grid-cols-1 gap-2">
          <KpiCard label="Projected Patients" value={overview.total_projected_patients} theme={theme} />
          <KpiCard label="Machines Needed" value={overview.total_machines_needed} theme={theme} />
          <KpiCard label="Model High-Risk Cohorts" value={overview.high_priority_count} accent theme={theme} />
        </div>
      </div>

      {chartData.length > 0 && (
        <div>
          <div className={`text-xs uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            Top Cancer Sites — Machines Needed
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 8 }}>
              <XAxis type="number" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} axisLine={false} tickLine={false} />
              <YAxis
                type="category"
                dataKey="name"
                width={90}
                tick={{ fontSize: 9, fill: isDark ? '#94a3b8' : '#475569' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#1e293b' : '#ffffff',
                  border: isDark ? '1px solid #334155' : '1px solid #cbd5e1',
                  fontSize: 11,
                }}
                labelStyle={{ color: isDark ? '#fff' : '#0f172a' }}
                formatter={(value: number) => [value.toLocaleString(), 'Machines']}
                labelFormatter={(_: unknown, payload: { payload: { fullName: string } }[]) =>
                  payload?.[0]?.payload?.fullName ?? ''
                }
              />
              <Bar dataKey="value" radius={0} maxBarSize={14}>
                {chartData.map((entry, i) => (
                  <Cell key={i} fill={PRIORITY_COLORS[entry.priority as Priority] ?? PRIORITY_COLORS.STANDARD} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div>
        <div className={`text-xs uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          All Cancer Sites
        </div>
        <div className="flex flex-col overflow-y-auto max-h-64">
          {overview.cancer_sites.map((row: OverviewRow) => (
            <button
              key={row.cancer_site}
              onClick={() => onCancerSiteClick(row.cancer_site)}
              className={`flex items-center justify-between px-2 py-2 border-b text-left transition-colors group ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span className={`text-xs flex-1 truncate pr-2 ${isDark ? 'text-slate-200 group-hover:text-white' : 'text-slate-700 group-hover:text-slate-900'}`}>
                {row.cancer_site}
              </span>
              <PriorityBadge priority={row.oncogrid_priority} />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
