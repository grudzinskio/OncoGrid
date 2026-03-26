import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import KpiCard from './shared/KpiCard'
import PriorityBadge from './shared/PriorityBadge'
import { PRIORITY_COLORS, type Priority } from '../theme'
import type { OverviewResponse, OverviewRow } from '../api/overview'

interface StatePanelProps {
  overview: OverviewResponse
  onCancerSiteClick: (cancerSite: string) => void
}

export default function StatePanel({ overview, onCancerSiteClick }: StatePanelProps) {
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
        <h2 className="text-white font-bold text-base mb-3">{overview.state}</h2>
        <div className="grid grid-cols-1 gap-2">
          <KpiCard label="Projected Patients" value={overview.total_projected_patients} />
          <KpiCard label="Machines Needed" value={overview.total_machines_needed} />
          <KpiCard label="Model High-Risk Cohorts" value={overview.high_priority_count} accent />
        </div>
      </div>

      {chartData.length > 0 && (
        <div>
          <div className="text-xs text-slate-400 uppercase tracking-wider mb-2">
            Top Cancer Sites — Machines Needed
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 8 }}>
              <XAxis type="number" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <YAxis
                type="category"
                dataKey="name"
                width={90}
                tick={{ fontSize: 9, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', fontSize: 11 }}
                labelStyle={{ color: '#fff' }}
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
        <div className="text-xs text-slate-400 uppercase tracking-wider mb-2">
          All Cancer Sites
        </div>
        <div className="flex flex-col overflow-y-auto max-h-64">
          {overview.cancer_sites.map((row: OverviewRow) => (
            <button
              key={row.cancer_site}
              onClick={() => onCancerSiteClick(row.cancer_site)}
              className="flex items-center justify-between px-2 py-2 border-b border-slate-700 hover:bg-slate-800 text-left transition-colors group"
            >
              <span className="text-xs text-slate-200 group-hover:text-white flex-1 truncate pr-2">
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
