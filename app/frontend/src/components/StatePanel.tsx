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

function SectionLabel({ children, isDark }: { children: React.ReactNode; isDark: boolean }) {
  return (
    <div className="flex items-center gap-2 mb-2.5">
      <span className="w-0.5 h-4 rounded-full bg-red-500 shrink-0" />
      <span className={`text-[10px] font-bold uppercase tracking-widest ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
        {children}
      </span>
    </div>
  )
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
    <div className="p-3 flex flex-col gap-5">
      {/* KPIs */}
      <div>
        <SectionLabel isDark={isDark}>Key Metrics</SectionLabel>
        <div className="grid grid-cols-1 gap-2">
          <KpiCard label="Projected Patients" value={overview.total_projected_patients} theme={theme} />
          <KpiCard label="Machines Needed" value={overview.total_machines_needed} theme={theme} />
          <KpiCard label="Model High-Risk Cohorts" value={overview.high_priority_count} accent theme={theme} />
        </div>
      </div>

      {/* Bar chart */}
      {chartData.length > 0 && (
        <div>
          <SectionLabel isDark={isDark}>Top Sites — Machines Needed</SectionLabel>
          <div className={`rounded-lg border p-2 ${isDark ? 'border-slate-700 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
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
                    border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                    borderRadius: '8px',
                    fontSize: 11,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                  }}
                  labelStyle={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 600 }}
                  formatter={(value: number) => [value.toLocaleString(), 'Machines']}
                  labelFormatter={(_: unknown, payload: { payload: { fullName: string } }[]) =>
                    payload?.[0]?.payload?.fullName ?? ''
                  }
                />
                <Bar dataKey="value" radius={[0, 3, 3, 0]} maxBarSize={12}>
                  {chartData.map((entry, i) => (
                    <Cell key={i} fill={PRIORITY_COLORS[entry.priority as Priority] ?? PRIORITY_COLORS.STANDARD} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Cancer site list */}
      <div>
        <SectionLabel isDark={isDark}>All Cancer Sites</SectionLabel>
        <div className={`flex flex-col overflow-y-auto max-h-64 rounded-lg border ${
          isDark ? 'border-slate-700' : 'border-slate-200'
        }`}>
          {overview.cancer_sites.map((row: OverviewRow, i) => (
            <button
              key={row.cancer_site}
              onClick={() => onCancerSiteClick(row.cancer_site)}
              className={`flex items-center justify-between px-3 py-2 text-left transition-all group ${
                i < overview.cancer_sites.length - 1
                  ? (isDark ? 'border-b border-slate-700/60' : 'border-b border-slate-100')
                  : ''
              } ${
                isDark
                  ? 'hover:bg-slate-700/60 hover:pl-4'
                  : 'hover:bg-blue-50 hover:pl-4'
              }`}
            >
              <span className={`text-xs flex-1 truncate pr-2 transition-colors ${
                isDark ? 'text-slate-300 group-hover:text-white' : 'text-slate-600 group-hover:text-slate-900'
              }`}>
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
