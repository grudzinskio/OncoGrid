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
    name: r.cancer_site.length > 20 ? r.cancer_site.slice(0, 18) + '…' : r.cancer_site,
    fullName: r.cancer_site,
    value: r.machines_needed ?? 0,
    priority: r.oncogrid_priority,
  }))

  const highPriorityCount = overview.cancer_sites.filter(s => s.oncogrid_priority === 'HIGH_PRIORITY').length

  return (
    <div className="p-4 flex flex-col gap-4">

      {/* KPI strip */}
      <div className="grid grid-cols-3 gap-2">
        <KpiCard
          label="Projected Patients"
          value={overview.total_projected_patients}
          theme={theme}
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-4 h-4" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
            </svg>
          }
        />
        <KpiCard
          label="Machines Needed"
          value={overview.total_machines_needed}
          theme={theme}
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-4 h-4" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25m18 0A2.25 2.25 0 0018.75 3H5.25A2.25 2.25 0 003 5.25m18 0H3" />
            </svg>
          }
        />
        <KpiCard
          label="High-Risk Cohorts"
          value={overview.high_priority_count}
          accent
          theme={theme}
          icon={
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-4 h-4" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
            </svg>
          }
        />
      </div>

      {/* HIGH PRIORITY sites alert */}
      {highPriorityCount > 0 && (
        <div className={cn(
          'flex items-center gap-2.5 rounded-lg px-3 py-2.5 border',
          isDark
            ? 'bg-red-950/40 border-red-800/50 text-red-300'
            : 'bg-red-50 border-red-200 text-red-700',
        )}>
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
          </span>
          <span className="text-xs font-semibold">
            {highPriorityCount} cancer site{highPriorityCount !== 1 ? 's' : ''} flagged HIGH PRIORITY
          </span>
        </div>
      )}

      {/* Top risk demographic cohorts */}
      {overview.top_risk_cohorts?.length > 0 && (
        <Card theme={theme} className="p-3">
          <SectionHeader
            theme={theme}
            title="Highest-risk cohorts"
            subtitle="Top 3 race × gender cohorts by GBC model score."
          />
          <div className="mt-3 flex flex-col gap-2">
            {overview.top_risk_cohorts.map((c: TopRiskCohort, i) => (
              <div
                key={i}
                className={cn(
                  'rounded-lg border p-3',
                  isDark ? 'border-slate-700/70 bg-slate-900/40' : 'border-slate-200 bg-slate-50',
                )}
              >
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div className={cn('text-xs font-semibold truncate', isDark ? 'text-slate-100' : 'text-slate-900')}>
                    {c.race}
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5">
                    <RiskPill probability={c.high_risk_probability} />
                    <PriorityBadge priority={c.oncogrid_priority} compact />
                  </div>
                </div>
                <div className={cn('text-[11px] flex items-center gap-1.5 flex-wrap', isDark ? 'text-slate-400' : 'text-slate-500')}>
                  <span>{c.gender}</span>
                  <span className="opacity-40">·</span>
                  <span className="truncate max-w-[10rem]">{c.cancer_site}</span>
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
            ))}
          </div>
        </Card>
      )}

      {/* Top sites chart */}
      <Card theme={theme} className="p-3">
        <SectionHeader theme={theme} title="Top sites by machines" subtitle="Machines needed by cancer site (top 8)." />
        {chartData.length > 0 ? (
          <div className={cn('mt-3 rounded-xl border p-2', isDark ? 'border-slate-800 bg-slate-900/30' : 'border-slate-200 bg-white')}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 10, top: 4, bottom: 4 }}>
                <XAxis type="number" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} axisLine={false} tickLine={false} />
                <ReTooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
                    color: isDark ? '#e2e8f0' : '#0f172a',
                    borderRadius: '10px',
                    fontSize: 11,
                    boxShadow: '0 10px 25px rgba(0,0,0,0.25)',
                  }}
                  itemStyle={{ color: isDark ? '#e2e8f0' : '#0f172a' }}
                  labelStyle={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 600 }}
                  formatter={(value: number) => [value.toLocaleString(), 'Machines']}
                  labelFormatter={(_: unknown, payload: any[]) => String(payload?.[0]?.payload?.fullName ?? '')}
                />
                <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={16}>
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

        {/* Cancer sites list */}
        <div className={cn('mt-5 pt-4 border-t', isDark ? 'border-slate-800' : 'border-slate-200')}>
          <SectionHeader theme={theme} title="Cancer sites" subtitle="Click any row to open cohort drill-down." />
          <div className="mt-3 flex flex-col gap-2">
            <Input theme={theme} placeholder="Search cancer sites…" value={siteSearch} onChange={e => setSiteSearch(e.target.value)} />
            <div className="flex items-center justify-between gap-2">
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

          {/* Sites list — fixed height with internal scroll */}
          <div className={cn('mt-3 overflow-y-auto max-h-[32rem] rounded-xl border panel-scroll', isDark ? 'border-slate-800' : 'border-slate-200')}>
            {sites.map((row: OverviewRow, i) => (
              <button
                key={row.cancer_site}
                onClick={() => onCancerSiteClick(row.cancer_site)}
                className={cn(
                  'w-full px-3 py-2.5 text-left transition-colors group',
                  i < sites.length - 1 ? (isDark ? 'border-b border-slate-800' : 'border-b border-slate-100') : '',
                  isDark ? 'hover:bg-slate-900/60' : 'hover:bg-blue-50/50',
                )}
              >
                {/* Row: site name + arrow */}
                <div className="flex items-center justify-between gap-2">
                  <div className={cn('text-xs font-semibold truncate', isDark ? 'text-slate-100' : 'text-slate-900')}>
                    {row.cancer_site}
                  </div>
                  <span className={cn('shrink-0 text-xs transition-colors', isDark ? 'text-slate-600 group-hover:text-slate-300' : 'text-slate-300 group-hover:text-slate-700')}>
                    →
                  </span>
                </div>
                {/* Row: machines + patients + badge */}
                <div className="mt-1 flex items-center gap-2 flex-wrap">
                  <span className={cn('text-[11px] font-mono tabular-nums', isDark ? 'text-slate-400' : 'text-slate-500')}>
                    {(row.machines_needed ?? 0).toLocaleString()} machines
                  </span>
                  <span className={cn('text-[10px] opacity-40', isDark ? 'text-slate-400' : 'text-slate-500')}>·</span>
                  <span className={cn('text-[11px] font-mono tabular-nums', isDark ? 'text-slate-400' : 'text-slate-500')}>
                    {(row.projected_patients ?? 0).toLocaleString()} patients
                  </span>
                  <PriorityBadge priority={row.oncogrid_priority} compact />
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
              Open top site cohorts
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
