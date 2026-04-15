import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip as ReTooltip, ResponsiveContainer, Cell } from 'recharts'
import KpiCard from './shared/KpiCard'
import PriorityBadge from './shared/PriorityBadge'
import RiskPill from './shared/RiskPill'
import { PRIORITY_COLORS, type Priority } from '../theme'
import type { OverviewResponse, OverviewRow, TopRiskCohort } from '../api/overview'
import Card from './shared/Card'
import SectionHeader from './shared/SectionHeader'
import Input from './shared/Input'
import Button from './shared/Button'
import { cn } from '../utils/cn'

interface StatePanelProps {
  overview: OverviewResponse
  onCancerSiteClick: (cancerSite: string) => void
  theme: 'dark' | 'light'
}

export default function StatePanel({ overview, onCancerSiteClick, theme }: StatePanelProps) {
  const isDark = theme === 'dark'
  const [siteSearch, setSiteSearch] = useState('')
  const [sortMode, setSortMode] = useState<'priority' | 'machines' | 'name'>('priority')

  const sites = useMemo(() => {
    const q = siteSearch.trim().toLowerCase()
    const filtered = overview.cancer_sites.filter(s => (q ? s.cancer_site.toLowerCase().includes(q) : true))
    const sorted = [...filtered].sort((a, b) => {
      if (sortMode === 'name') return a.cancer_site.localeCompare(b.cancer_site)
      if (sortMode === 'machines') return (b.machines_needed ?? -1) - (a.machines_needed ?? -1)
      // priority (fallback): HIGH_PRIORITY first, then machines
      const pa = a.oncogrid_priority === 'HIGH_PRIORITY' ? 0 : 1
      const pb = b.oncogrid_priority === 'HIGH_PRIORITY' ? 0 : 1
      if (pa !== pb) return pa - pb
      return (b.machines_needed ?? -1) - (a.machines_needed ?? -1)
    })
    return sorted
  }, [overview.cancer_sites, siteSearch, sortMode])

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
      <Card theme={theme} className="p-3">
        <SectionHeader theme={theme} title="Key metrics" subtitle="State-level totals derived from the model output." />
        <div className="mt-3 grid grid-cols-1 gap-2">
          <KpiCard label="Projected Patients" value={overview.total_projected_patients} theme={theme} />
          <KpiCard label="Machines Needed" value={overview.total_machines_needed} theme={theme} />
          <KpiCard label="Model High-Risk Cohorts" value={overview.high_priority_count} accent theme={theme} />
        </div>
      </Card>

      {/* Top risk demographic cohorts */}
      {overview.top_risk_cohorts?.length > 0 && (
        <Card theme={theme} className="p-3">
          <SectionHeader
            theme={theme}
            title="Highest-risk demographic cohorts"
            subtitle="Top 3 race × gender cohorts by GBC model score across all cancer sites in this state."
          />
          <div className="mt-3 flex flex-col gap-2">
            {overview.top_risk_cohorts.map((c: TopRiskCohort, i) => (
              <div
                key={i}
                className={cn(
                  'rounded-lg border p-2.5 flex items-start justify-between gap-3',
                  isDark ? 'border-slate-700/70 bg-slate-900/40' : 'border-slate-200 bg-slate-50',
                )}
              >
                <div className="min-w-0">
                  <div className={cn('text-xs font-semibold truncate', isDark ? 'text-slate-100' : 'text-slate-900')}>
                    {c.race}
                  </div>
                  <div className={cn('text-[11px] mt-0.5 flex items-center gap-1.5 flex-wrap', isDark ? 'text-slate-400' : 'text-slate-500')}>
                    <span>{c.gender}</span>
                    <span className="opacity-40">·</span>
                    <span className="truncate max-w-[9rem]">{c.cancer_site}</span>
                    {c.mortality_to_incidence_ratio != null && (
                      <>
                        <span className="opacity-40">·</span>
                        <span className="font-mono">
                          M/I <span className={cn('font-semibold', c.mortality_to_incidence_ratio > 0.5 ? 'text-red-400' : c.mortality_to_incidence_ratio > 0.35 ? 'text-orange-400' : 'text-green-400')}>
                            {c.mortality_to_incidence_ratio.toFixed(3)}
                          </span>
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1.5">
                  <RiskPill probability={c.high_risk_probability} />
                  <PriorityBadge priority={c.oncogrid_priority} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card theme={theme} className="p-3">
        <SectionHeader theme={theme} title="Top sites" subtitle="Machines needed by cancer site (top 8)." />
        {chartData.length > 0 ? (
          <div className={cn('mt-3 rounded-xl border p-2', isDark ? 'border-slate-800 bg-slate-900/30' : 'border-slate-200 bg-white')}>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 8, top: 4, bottom: 4 }}>
                <XAxis type="number" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} axisLine={false} tickLine={false} />
                <ReTooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                    borderRadius: '10px',
                    fontSize: 11,
                    boxShadow: '0 10px 25px rgba(0,0,0,0.25)',
                  }}
                  labelStyle={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 600 }}
                  formatter={(value: number) => [value.toLocaleString(), 'Machines']}
                  labelFormatter={(_: unknown, payload: any[]) => String(payload?.[0]?.payload?.fullName ?? '')}
                />
                <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={14}>
                  {chartData.map((entry, i) => (
                    <Cell key={i} fill={PRIORITY_COLORS[entry.priority as Priority] ?? PRIORITY_COLORS.STANDARD} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className={cn('mt-3 text-xs', isDark ? 'text-slate-500' : 'text-slate-500')}>No site-level machine estimates available.</div>
        )}

        <div className={cn('mt-5 pt-5 border-t', isDark ? 'border-slate-800' : 'border-slate-200')}>
          <SectionHeader theme={theme} title="Cancer sites" subtitle="Nothing is hidden — browse all sites and click any row to open cohorts." />
          <div className="mt-3 grid grid-cols-1 gap-2">
            <Input theme={theme} placeholder="Search cancer sites…" value={siteSearch} onChange={e => setSiteSearch(e.target.value)} />
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className={cn('text-[11px]', isDark ? 'text-slate-400' : 'text-slate-500')}>
                {sites.length.toLocaleString()} site{sites.length !== 1 ? 's' : ''}
              </div>
              <div className="flex items-center gap-2">
                <span className={cn('text-[11px]', isDark ? 'text-slate-400' : 'text-slate-500')}>Sort</span>
                <select
                  value={sortMode}
                  onChange={e => setSortMode(e.target.value as typeof sortMode)}
                  aria-label="Sort sites"
                  className={cn(
                    'rounded-md border px-2 py-1 text-xs outline-none',
                    isDark ? 'border-slate-700 bg-slate-950 text-slate-200' : 'border-slate-300 bg-white text-slate-700',
                  )}
                >
                  <option value="priority">Priority</option>
                  <option value="machines">Machines</option>
                  <option value="name">Name</option>
                </select>
              </div>
            </div>
          </div>

          <div className={cn('mt-3 overflow-y-auto max-h-[28rem] rounded-xl border', isDark ? 'border-slate-800' : 'border-slate-200')}>
            {sites.map((row: OverviewRow, i) => (
              <button
                key={row.cancer_site}
                onClick={() => onCancerSiteClick(row.cancer_site)}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 text-left transition-colors group',
                  i < sites.length - 1 ? (isDark ? 'border-b border-slate-800' : 'border-b border-slate-100') : '',
                  isDark ? 'hover:bg-slate-900/60' : 'hover:bg-blue-50/50',
                )}
              >
                <div className="min-w-0 pr-2">
                  <div className={cn('text-xs font-semibold truncate', isDark ? 'text-slate-100' : 'text-slate-900')}>
                    {row.cancer_site}
                  </div>
                  <div className={cn('mt-0.5 text-[11px] flex items-center gap-2', isDark ? 'text-slate-400' : 'text-slate-500')}>
                    <span className="font-mono tabular-nums">
                      {(row.machines_needed ?? 0).toLocaleString()} machines
                    </span>
                    <span className="opacity-40">·</span>
                    <span className="font-mono tabular-nums">
                      {(row.projected_patients ?? 0).toLocaleString()} patients
                    </span>
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-2">
                  <PriorityBadge priority={row.oncogrid_priority} />
                  <span className={cn('text-xs', isDark ? 'text-slate-500 group-hover:text-white' : 'text-slate-400 group-hover:text-slate-900')}>→</span>
                </div>
              </button>
            ))}
          </div>
          <div className="mt-3">
            <Button
              theme={theme}
              variant="primary"
              onClick={() => onCancerSiteClick((overview.cancer_sites[0]?.cancer_site) ?? '')}
              disabled={!overview.cancer_sites.length}
            >
              Open Cohorts for top site
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
