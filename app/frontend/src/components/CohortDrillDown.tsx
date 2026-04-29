import { useEffect, useMemo, useState } from 'react'
import { type CohortRow } from '../api/cohorts'
import { cohortFlagExplanation, cohortFlagSummary } from '../utils/cohortFlagExplanation'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip as ReTooltip,
  ResponsiveContainer, Cell, ReferenceLine, Legend, type LabelProps,
} from 'recharts'
import {
  flexRender, getCoreRowModel, getSortedRowModel,
  type ColumnDef, type SortingState, useReactTable,
} from '@tanstack/react-table'
import PriorityBadge from './shared/PriorityBadge'
import Card from './shared/Card'
import SectionHeader from './shared/SectionHeader'
import Input from './shared/Input'
import Button from './shared/Button'
import Drawer from './shared/Drawer'
import { cn } from '../utils/cn'
import { PRIORITY_COLORS, PRIORITY_ORDER, type Priority } from '../theme'
import { useDemoData } from '../data/DemoDataProvider'

interface CohortDrillDownProps {
  state: string
  cancerSite: string
  onBack: () => void
  theme: 'dark' | 'light'
}

function MiBar({ value, max, isDark }: { value: number; max: number; isDark: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  const color = value > 0.5 ? '#ef4444' : value > 0.4 ? '#f97316' : value > 0.3 ? '#eab308' : '#22c55e'
  return (
    <div className="flex items-center gap-2 w-full">
      <div className={cn('flex-1 rounded-full h-2 min-w-[3rem]', isDark ? 'bg-slate-700/60' : 'bg-slate-200')}>
        <div className="h-2 rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
      <span className={cn('text-[11px] font-mono w-10 text-right tabular-nums shrink-0', isDark ? 'text-slate-200' : 'text-slate-700')}>
        {value.toFixed(3)}
      </span>
    </div>
  )
}

// Custom label for reference lines — always readable against any background
function AvgRefLabel({ viewBox, value, isDark }: LabelProps & { value: string; isDark: boolean }) {
  const vb = viewBox as { x?: number; y?: number; height?: number }
  const x = (vb?.x ?? 0) + 5
  const y = (vb?.y ?? 0) + (vb?.height ?? 0) / 2 - 10
  return (
    <g>
      <rect x={x - 3} y={y - 11} width={String(value).length * 6.2 + 6} height={14} rx={3} fill="rgba(14,165,233,0.18)" />
      <text x={x} y={y} fill={isDark ? '#7dd3fc' : '#0369a1'} fontSize={9} fontWeight={600} fontFamily="monospace">
        {value}
      </text>
    </g>
  )
}

export default function CohortDrillDown({ state, cancerSite, onBack, theme }: CohortDrillDownProps) {
  const isDark = theme === 'dark'
  const { getCohorts, peekCohorts } = useDemoData()
  const [cohorts, setCohorts] = useState<CohortRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [onlyHighPriority, setOnlyHighPriority] = useState(false)
  const [onlyModelFlagged, setOnlyModelFlagged] = useState(false)
  const [priorityFilter, setPriorityFilter] = useState<Set<string>>(new Set())
  const [riskMin, setRiskMin] = useState(0)
  const [riskMax, setRiskMax] = useState(100)
  const [sorting, setSorting] = useState<SortingState>([{ id: 'mortality_to_incidence_ratio', desc: true }])
  const [detailRow, setDetailRow] = useState<CohortRow | null>(null)

  useEffect(() => {
    const cached = peekCohorts(state, cancerSite)
    if (cached) {
      setCohorts(cached.cohorts)
      setLoading(false)
      setError(null)
      return
    }
    setLoading(true)
    setError(null)
    getCohorts(state, cancerSite)
      .then(data => setCohorts(data.cohorts))
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false))
  }, [cancerSite, getCohorts, peekCohorts, state])

  const priorities = useMemo(() => {
    const set = new Set<string>()
    cohorts.forEach(c => set.add(c.oncogrid_priority))
    return [...set].sort((a, b) => (PRIORITY_ORDER[a as Priority] ?? 99) - (PRIORITY_ORDER[b as Priority] ?? 99))
  }, [cohorts])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const minP = Math.max(0, Math.min(100, riskMin)) / 100
    const maxP = Math.max(0, Math.min(100, riskMax)) / 100
    return cohorts.filter(c => {
      if (onlyHighPriority && c.oncogrid_priority !== 'HIGH_PRIORITY') return false
      if (onlyModelFlagged && !c.predicted_high_risk) return false
      if (priorityFilter.size > 0 && !priorityFilter.has(c.oncogrid_priority)) return false
      const p = c.high_risk_probability
      if (p !== null && (p < minP || p > maxP)) return false
      if (!q) return true
      return (
        c.race.toLowerCase().includes(q) ||
        c.gender.toLowerCase().includes(q) ||
        c.oncogrid_priority.toLowerCase().includes(q)
      )
    })
  }, [cohorts, search, onlyHighPriority, onlyModelFlagged, priorityFilter, riskMin, riskMax])

  // ── Race × M/I ratio (primary equity signal) ───────────────────────────
  const racesMiData = useMemo(() => {
    const acc = new Map<string, { total: number; count: number }>()
    cohorts.forEach(c => {
      if (c.mortality_to_incidence_ratio == null) return
      const prev = acc.get(c.race) ?? { total: 0, count: 0 }
      acc.set(c.race, { total: prev.total + c.mortality_to_incidence_ratio, count: prev.count + 1 })
    })
    return [...acc.entries()]
      .map(([race, { total, count }]) => ({ race: race.length > 28 ? race.slice(0, 26) + '…' : race, mi: total / count }))
      .sort((a, b) => b.mi - a.mi)
      .slice(0, 10)
  }, [cohorts])

  const avgMiAll = useMemo(() => {
    const vals = cohorts.map(c => c.mortality_to_incidence_ratio).filter((v): v is number => v != null)
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null
  }, [cohorts])

  const maxMi = useMemo(() => Math.max(...racesMiData.map(d => d.mi), 0.01), [racesMiData])

  // ── Incidence vs Mortality by race (grouped bar — shows WHY M/I differs) ─
  const incVsMortData = useMemo(() => {
    const acc = new Map<string, { incSum: number; mortSum: number; count: number }>()
    cohorts.forEach(c => {
      if (c.incidence_rate == null || c.mortality_rate == null) return
      const key = c.race.length > 24 ? c.race.slice(0, 22) + '…' : c.race
      const prev = acc.get(key) ?? { incSum: 0, mortSum: 0, count: 0 }
      acc.set(key, { incSum: prev.incSum + c.incidence_rate, mortSum: prev.mortSum + c.mortality_rate, count: prev.count + 1 })
    })
    return [...acc.entries()]
      .map(([race, { incSum, mortSum, count }]) => ({
        race,
        incidence: Math.round((incSum / count) * 10) / 10,
        mortality: Math.round((mortSum / count) * 10) / 10,
      }))
      .sort((a, b) => b.incidence - a.incidence)
      .slice(0, 10)
  }, [cohorts])

  // ── Priority distribution ──────────────────────────────────────────────
  const priorityDist = useMemo(() => {
    const counts = new Map<string, number>()
    cohorts.forEach(c => counts.set(c.oncogrid_priority, (counts.get(c.oncogrid_priority) ?? 0) + 1))
    return [...counts.entries()]
      .map(([priority, value]) => ({ priority, value }))
      .sort((a, b) => (PRIORITY_ORDER[a.priority as Priority] ?? 99) - (PRIORITY_ORDER[b.priority as Priority] ?? 99))
  }, [cohorts])

  const summary = useMemo(() => {
    const mis = cohorts.map(c => c.mortality_to_incidence_ratio).filter((x): x is number => x != null).sort((a, b) => a - b)
    return {
      medianMi: mis.length ? mis[Math.floor(mis.length / 2)] : null,
      maxMi: mis.length ? mis[mis.length - 1] : null,
      modelFlagged: cohorts.filter(c => !!c.predicted_high_risk).length,
    }
  }, [cohorts])

  const highPriority = cohorts.filter(c => c.oncogrid_priority === 'HIGH_PRIORITY')
  const topByMi = [...cohorts].sort((a, b) => (b.mortality_to_incidence_ratio ?? 0) - (a.mortality_to_incidence_ratio ?? 0))[0]

  // ── table columns ───────────────────────────────────────────────────────
  const columns = useMemo<ColumnDef<CohortRow>[]>(() => [
    {
      header: 'Race',
      accessorKey: 'race',
      cell: info => (
        <span className={cn('text-xs font-medium', isDark ? 'text-slate-100' : 'text-slate-900')}>
          {String(info.getValue())}
        </span>
      ),
    },
    {
      header: 'Gender',
      accessorKey: 'gender',
      cell: info => (
        <span className={cn('text-xs', isDark ? 'text-slate-300' : 'text-slate-600')}>
          {String(info.getValue())}
        </span>
      ),
    },
    {
      id: 'mortality_to_incidence_ratio',
      header: 'M/I Ratio ↓',
      accessorFn: r => r.mortality_to_incidence_ratio,
      sortingFn: 'basic',
      cell: info => {
        const v = info.row.original.mortality_to_incidence_ratio
        if (v == null) return <span className={cn('text-xs font-mono', isDark ? 'text-slate-500' : 'text-slate-400')}>—</span>
        return <MiBar value={v} max={maxMi} isDark={isDark} />
      },
    },
    {
      id: 'incidence_rate',
      header: 'Incidence',
      accessorFn: r => r.incidence_rate,
      sortingFn: 'basic',
      cell: info => {
        const v = info.row.original.incidence_rate
        return (
          <span className={cn('text-xs font-mono tabular-nums', isDark ? 'text-sky-300' : 'text-sky-700')}>
            {typeof v === 'number' ? `${v.toFixed(1)}/100K` : '—'}
          </span>
        )
      },
    },
    {
      id: 'mortality_rate',
      header: 'Mortality',
      accessorFn: r => r.mortality_rate,
      sortingFn: 'basic',
      cell: info => {
        const v = info.row.original.mortality_rate
        return (
          <span className={cn('text-xs font-mono tabular-nums', isDark ? 'text-red-300' : 'text-red-600')}>
            {typeof v === 'number' ? `${v.toFixed(1)}/100K` : '—'}
          </span>
        )
      },
    },
    {
      header: 'Priority',
      accessorKey: 'oncogrid_priority',
      cell: info => <PriorityBadge priority={String(info.getValue())} />,
    },
    {
      id: 'why',
      header: 'Signal',
      accessorFn: r => r.oncogrid_priority,
      enableSorting: false,
      cell: info => (
        <span className={cn('text-xs', isDark ? 'text-slate-300' : 'text-slate-600')}>
          {cohortFlagSummary(info.row.original.oncogrid_priority)}
        </span>
      ),
    },
  ], [isDark, maxMi])

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: row => `${row.state}|${row.cancer_site}|${row.race}|${row.gender}|${row.oncogrid_priority}`,
  })
  const rows = table.getRowModel().rows

  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    border: isDark ? '1px solid #334155' : '1px solid #e2e8f0',
    color: isDark ? '#e2e8f0' : '#0f172a',
    borderRadius: '10px',
    fontSize: 11,
    boxShadow: '0 10px 25px rgba(0,0,0,0.25)',
  }

  // ── priority insight message ───────────────────────────────────────────
  const priorityMessage = useMemo(() => {
    const counts = new Map<string, number>()
    cohorts.forEach(c => counts.set(c.oncogrid_priority, (counts.get(c.oncogrid_priority) ?? 0) + 1))
    const hp = counts.get('HIGH_PRIORITY') ?? 0
    const gap = counts.get('DEMOGRAPHIC_GAP') ?? 0
    const vol = counts.get('VOLUME_ONLY') ?? 0
    if (hp > 0) return { text: `${hp} cohort${hp > 1 ? 's' : ''} are HIGH PRIORITY — high equity gap + high forecast volume. These are OncoGrid's highest-urgency targets.`, color: 'red' }
    if (gap > 0) return { text: `${gap} cohort${gap > 1 ? 's' : ''} have a DEMOGRAPHIC GAP — high M/I ratio disparity despite lower forecast volume. These groups are being underserved relative to their diagnosis rate.`, color: 'orange' }
    if (vol > 0) return { text: `All ${vol} cohort${vol > 1 ? 's' : ''} are VOLUME ONLY — high caseload with no detected demographic equity gap. M/I ratios are within normal range for this cancer site.`, color: 'yellow' }
    return { text: 'All cohorts are STANDARD — neither a volume nor equity gap signal was detected for this cancer site.', color: 'slate' }
  }, [cohorts])

  return (
    <div className={cn('min-h-full', isDark ? 'bg-slate-950' : 'bg-slate-50')}>

      {/* Sticky header */}
      <div className={cn('px-5 py-3.5 border-b shrink-0 sticky top-0 z-20 overflow-hidden', isDark ? 'border-sky-900/40 bg-[#07101d]/95 backdrop-blur-sm' : 'border-slate-200 bg-white/95 backdrop-blur-sm')}>
        {/* Top gradient accent */}
        <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-red-600/50 via-red-500/20 to-transparent" />
        <div className={cn('flex items-center gap-1.5 text-[11px] mb-2.5', isDark ? 'text-slate-500' : 'text-slate-400')}>
          <button onClick={onBack} className={cn('hover:underline transition-colors', isDark ? 'hover:text-slate-200' : 'hover:text-slate-700')}>
            All States
          </button>
          <span className="opacity-50">›</span>
          <button onClick={onBack} className={cn('font-medium hover:underline transition-colors', isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-700')}>
            {state}
          </button>
          <span className="opacity-50">›</span>
          <span className={cn('truncate max-w-64 font-medium', isDark ? 'text-slate-300' : 'text-slate-600')}>{cancerSite}</span>
        </div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className={cn('font-bold text-lg leading-tight tracking-tight', isDark ? 'text-white' : 'text-slate-900')}>{cancerSite}</h2>
            <p className={cn('text-xs mt-0.5 flex items-center gap-2', isDark ? 'text-slate-400' : 'text-slate-500')}>
              <span>{state}</span>
              <span className="opacity-40">·</span>
              <span>Demographic Risk Cohorts</span>
              <span className="opacity-40">·</span>
              <span>Sorted by M/I Ratio</span>
            </p>
          </div>
          <button
            onClick={onBack}
            className={cn(
              'shrink-0 flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-all',
              isDark ? 'border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 hover:bg-slate-800'
                     : 'border-slate-300 text-slate-600 hover:text-slate-900 hover:border-slate-400 hover:bg-slate-50',
            )}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-3.5 h-3.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
            </svg>
            Back
          </button>
        </div>
      </div>

      {/* HIGH PRIORITY alert — dramatic full-bleed banner */}
      {!loading && highPriority.length > 0 && (
        <div className="relative bg-gradient-to-r from-red-700 via-red-600 to-red-700/80 px-5 py-3.5 shrink-0 overflow-hidden">
          {/* Subtle pattern overlay */}
          <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'repeating-linear-gradient(45deg, transparent, transparent 10px, rgba(255,255,255,0.1) 10px, rgba(255,255,255,0.1) 11px)' }} />
          <div className="relative flex items-center gap-3">
            <div className="shrink-0 flex items-center justify-center w-8 h-8 rounded-lg bg-white/15 border border-white/20">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4 text-white">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
              </svg>
            </div>
            <div>
              <div className="text-white text-sm font-bold tracking-wide">
                {highPriority.length} HIGH PRIORITY cohort{highPriority.length !== 1 ? 's' : ''} detected
              </div>
              {topByMi?.mortality_to_incidence_ratio != null && (
                <div className="text-red-100 text-xs mt-0.5">
                  Peak disparity: <span className="font-semibold text-white">{topByMi.race} · {topByMi.gender}</span>
                  {' '}— M/I ratio <span className="font-mono font-bold text-white">{topByMi.mortality_to_incidence_ratio.toFixed(3)}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {!loading && !error && (
        <>
          {/* Priority context banner */}
          <div className={cn(
            'mx-4 mt-4 px-4 py-2.5 rounded-lg border text-xs flex items-start gap-2',
            priorityMessage.color === 'red'    ? (isDark ? 'border-red-800/60 bg-red-950/40 text-red-300'       : 'border-red-200 bg-red-50 text-red-700')    :
            priorityMessage.color === 'orange' ? (isDark ? 'border-orange-800/60 bg-orange-950/40 text-orange-300' : 'border-orange-200 bg-orange-50 text-orange-700') :
            priorityMessage.color === 'yellow' ? (isDark ? 'border-yellow-800/60 bg-yellow-950/40 text-yellow-300' : 'border-yellow-200 bg-yellow-50 text-yellow-700') :
                                                 (isDark ? 'border-slate-700 bg-slate-900/40 text-slate-400'   : 'border-slate-200 bg-slate-50 text-slate-600'),
          )}>
            <span className="font-semibold shrink-0">OncoGrid:</span>
            <span>{priorityMessage.text}</span>
          </div>

          {/* KPI cards */}
          <div className="px-4 pt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Total cohorts', value: cohorts.length.toLocaleString(), accent: false },
              { label: 'Model-flagged', value: summary.modelFlagged.toLocaleString(), accent: false },
              { label: 'Median M/I ratio', value: summary.medianMi != null ? summary.medianMi.toFixed(3) : '—', accent: summary.medianMi != null && summary.medianMi > 0.45 },
              { label: 'Peak M/I ratio', value: summary.maxMi != null ? summary.maxMi.toFixed(3) : '—', accent: true },
            ].map(({ label, value, accent }) => (
              <div
                key={label}
                className={cn(
                  'relative rounded-xl border p-4 flex flex-col gap-1.5 overflow-hidden',
                  isDark ? 'border-sky-900/40 bg-[#08101f] shadow-sm shadow-black/30' : 'border-slate-200 bg-white shadow-sm',
                )}
              >
                <div className={cn(
                  'absolute left-0 top-0 bottom-0 w-[3px] rounded-l-xl',
                  accent ? 'bg-red-500' : 'bg-blue-500/60',
                )} />
                <div className={cn('text-[10px] font-bold uppercase tracking-widest', isDark ? 'text-slate-400' : 'text-slate-500')}>{label}</div>
                <div className={cn('text-2xl font-bold tabular-nums leading-none tracking-tight', accent ? 'text-red-400' : (isDark ? 'text-white' : 'text-slate-900'))}>
                  {value}
                </div>
                {accent && <div className="absolute inset-0 pointer-events-none bg-gradient-to-br from-red-500/5 to-transparent rounded-xl" />}
              </div>
            ))}
          </div>

          {/* Charts row */}
          <div className="px-4 pt-3 grid grid-cols-1 lg:grid-cols-2 gap-3">

            {/* Chart 1: M/I ratio by race */}
            <Card theme={theme} className="p-3">
              <SectionHeader
                theme={theme}
                title="Mortality-to-Incidence ratio by race"
                subtitle="Higher = more patients dying per diagnosis. Values above 0.45 indicate a demographic gap. Dashed line = cohort average."
              />
              {racesMiData.length > 0 ? (
                <div className="mt-3">
                  <ResponsiveContainer width="100%" height={Math.max(220, racesMiData.length * 40)}>
                    <BarChart data={racesMiData} layout="vertical" margin={{ left: 0, right: 56, top: 4, bottom: 4 }}>
                      <XAxis
                        type="number"
                        domain={[0, maxMi * 1.18]}
                        tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }}
                        axisLine={false} tickLine={false}
                        tickFormatter={v => v.toFixed(2)}
                      />
                      <YAxis
                        type="category" dataKey="race" width={158}
                        tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }}
                        axisLine={false} tickLine={false}
                      />
                      <ReTooltip
                        contentStyle={tooltipStyle}
                        itemStyle={{ color: isDark ? '#e2e8f0' : '#0f172a' }}
                        labelStyle={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 600 }}
                        formatter={(v: number) => [`${v.toFixed(4)}`, 'Avg M/I ratio']}
                      />
                      {avgMiAll != null && (
                        <ReferenceLine
                          x={avgMiAll}
                          stroke={isDark ? '#38bdf8' : '#0369a1'}
                          strokeDasharray="5 3"
                          strokeWidth={1.5}
                          label={<AvgRefLabel value={`avg ${avgMiAll.toFixed(3)}`} isDark={isDark} />}
                        />
                      )}
                      <Bar dataKey="mi" radius={[0, 4, 4, 0]} maxBarSize={24}>
                        {racesMiData.map((entry, i) => (
                          <Cell
                            key={i}
                            fill={entry.mi > 0.5 ? '#ef4444' : entry.mi > 0.4 ? '#f97316' : entry.mi > 0.3 ? '#eab308' : '#22c55e'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                  <div className={cn('mt-2 flex flex-wrap items-center gap-4 text-[10px]', isDark ? 'text-slate-400' : 'text-slate-500')}>
                    {[['#22c55e', '≤0.30 low'], ['#eab308', '0.30–0.40 moderate'], ['#f97316', '0.40–0.50 elevated'], ['#ef4444', '>0.50 high gap']].map(([color, label]) => (
                      <span key={label} className="flex items-center gap-1">
                        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: color }} />
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className={cn('mt-3 text-xs', isDark ? 'text-slate-500' : 'text-slate-500')}>
                  No M/I ratio data available for this cohort.
                </div>
              )}
            </Card>

            {/* Chart 2: Incidence vs Mortality by race (explains WHY M/I differs) */}
            <Card theme={theme} className="p-3">
              <SectionHeader
                theme={theme}
                title="Incidence vs mortality rate by race"
                subtitle="Blue = new diagnoses / 100K. Red = deaths / 100K. A large red bar relative to blue shows where treatment gaps exist."
              />
              {incVsMortData.length > 0 ? (
                <div className="mt-3">
                  <ResponsiveContainer width="100%" height={Math.max(220, incVsMortData.length * 40)}>
                    <BarChart data={incVsMortData} layout="vertical" margin={{ left: 0, right: 56, top: 4, bottom: 4 }}>
                      <XAxis
                        type="number"
                        tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }}
                        axisLine={false} tickLine={false}
                        tickFormatter={v => `${v}`}
                      />
                      <YAxis
                        type="category" dataKey="race" width={158}
                        tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }}
                        axisLine={false} tickLine={false}
                      />
                      <ReTooltip
                        contentStyle={tooltipStyle}
                        itemStyle={{ color: isDark ? '#e2e8f0' : '#0f172a' }}
                        labelStyle={{ color: isDark ? '#fff' : '#0f172a', fontWeight: 600 }}
                        formatter={(v: number, name: string) => [`${v.toFixed(1)} / 100K`, name === 'incidence' ? 'Incidence' : 'Mortality']}
                      />
                      <Legend
                        iconType="square"
                        iconSize={10}
                        wrapperStyle={{ fontSize: 10, color: isDark ? '#94a3b8' : '#475569', paddingTop: 8 }}
                        formatter={(v: string) => v === 'incidence' ? 'Incidence / 100K' : 'Mortality / 100K'}
                      />
                      <Bar dataKey="incidence" fill="#0ea5e9" radius={[0, 0, 0, 0]} maxBarSize={12} barSize={12} />
                      <Bar dataKey="mortality" fill="#ef4444" radius={[0, 4, 4, 0]} maxBarSize={12} barSize={12} />
                    </BarChart>
                  </ResponsiveContainer>
                  <div className={cn('mt-1 text-[10px]', isDark ? 'text-slate-500' : 'text-slate-500')}>
                    Averaged across genders. Large mortality-to-incidence gap = treatment access or care quality disparity.
                  </div>
                </div>
              ) : (
                <div className={cn('mt-3 text-xs', isDark ? 'text-slate-500' : 'text-slate-500')}>
                  Incidence/mortality rate data not available — check whether demographic_risk_profiles_raw populated correctly.
                </div>
              )}
            </Card>
          </div>

          {/* Priority distribution + filters */}
          <div className="px-4 pt-3">
            <Card theme={theme} className="p-3">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div>
                  <SectionHeader theme={theme} title="Priority distribution" subtitle="How cohorts split across OncoGrid tiers." />
                  <div className="mt-3 h-32">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={priorityDist} layout="vertical" margin={{ left: 8, right: 48, top: 2, bottom: 2 }}>
                        <XAxis type="number" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }} axisLine={false} tickLine={false} />
                        <YAxis
                          type="category" dataKey="priority" width={120}
                          tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#475569' }}
                          axisLine={false} tickLine={false}
                          tickFormatter={(v: string) => v.replace(/_/g, ' ')}
                        />
                        <ReTooltip
                          contentStyle={tooltipStyle}
                          itemStyle={{ color: isDark ? '#e2e8f0' : '#0f172a' }}
                          formatter={(v: number) => [v.toLocaleString(), 'Cohorts']}
                        />
                        <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={16}>
                          {priorityDist.map((entry, i) => (
                            <Cell key={i} fill={PRIORITY_COLORS[entry.priority as Priority] ?? PRIORITY_COLORS.STANDARD} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-2">
                  <SectionHeader
                    theme={theme}
                    title="Filters"
                    subtitle="Apply to the table."
                    right={
                      <Button theme={theme} variant="ghost" size="sm" onClick={() => {
                        setSearch(''); setOnlyHighPriority(false); setOnlyModelFlagged(false)
                        setPriorityFilter(new Set()); setRiskMin(0); setRiskMax(100)
                      }}>Reset</Button>
                    }
                  />
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input theme={theme} placeholder="Search race, gender, priority…" value={search} onChange={e => setSearch(e.target.value)} />
                    <div className="flex flex-wrap gap-2 items-center">
                      {priorities.map(p => {
                        const active = priorityFilter.has(p)
                        return (
                          <button key={p} type="button"
                            onClick={() => setPriorityFilter(prev => {
                              const next = new Set(prev)
                              active ? next.delete(p) : next.add(p)
                              return next
                            })}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors',
                              active
                                ? (isDark ? 'border-slate-500 bg-slate-800 text-white' : 'border-slate-400 bg-slate-100 text-slate-900')
                                : (isDark ? 'border-slate-700 text-slate-300 hover:border-slate-500' : 'border-slate-300 text-slate-600 hover:border-slate-400'),
                            )}
                          >
                            <span className="inline-block w-2 h-2 rounded-sm" style={{ backgroundColor: PRIORITY_COLORS[p as Priority] ?? PRIORITY_COLORS.STANDARD }} />
                            <span className="whitespace-nowrap">{p.replace(/_/g, ' ')}</span>
                          </button>
                        )
                      })}
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <label className={cn('inline-flex items-center gap-2 cursor-pointer select-none', isDark ? 'text-slate-300' : 'text-slate-600')}>
                        <input type="checkbox" checked={onlyHighPriority} onChange={e => setOnlyHighPriority(e.target.checked)} />
                        HIGH PRIORITY only
                      </label>
                      <label className={cn('inline-flex items-center gap-2 cursor-pointer select-none', isDark ? 'text-slate-300' : 'text-slate-600')}>
                        <input type="checkbox" checked={onlyModelFlagged} onChange={e => setOnlyModelFlagged(e.target.checked)} />
                        Model-flagged only
                      </label>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>GBC score</span>
                      <Input theme={theme} type="number" min={0} max={100} value={riskMin} onChange={e => setRiskMin(Number(e.target.value))} className="w-16" />
                      <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>–</span>
                      <Input theme={theme} type="number" min={0} max={100} value={riskMax} onChange={e => setRiskMax(Number(e.target.value))} className="w-16" />
                      <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>%</span>
                    </div>
                  </div>
                  <div className={cn('mt-3 text-xs', isDark ? 'text-slate-400' : 'text-slate-500')}>
                    Showing <span className={cn('font-mono', isDark ? 'text-white' : 'text-slate-900')}>{rows.length}</span> of{' '}
                    <span className={cn('font-mono', isDark ? 'text-white' : 'text-slate-900')}>{cohorts.length}</span> cohorts
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </>
      )}

      {/* Loading / error */}
      {loading && (
        <div className="flex flex-col items-center justify-center h-32 gap-2 text-slate-500">
          <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
          <span className="text-sm">Loading cohorts…</span>
        </div>
      )}
      {error && !loading && (
        <div className={cn('mx-4 my-4 p-4 rounded-lg border flex items-start gap-3', isDark ? 'border-red-800 bg-red-950/50 text-red-300' : 'border-red-200 bg-red-50 text-red-700')}>
          <p className="text-xs font-semibold">{error}</p>
        </div>
      )}

      {/* Table */}
      {!loading && !error && (
        <div className="px-4 pb-10 mt-3">
          <Card theme={theme} className="overflow-hidden">
            {/* Header */}
            <div className={cn('border-b', isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-slate-50')}>
              <div className="grid grid-cols-[1.6fr_0.7fr_1.8fr_1fr_1fr_1.1fr_0.9fr]">
                {table.getHeaderGroups().map(hg =>
                  hg.headers.map(header => {
                    const canSort = header.column.getCanSort()
                    const sortDir = header.column.getIsSorted()
                    return (
                      <button
                        key={header.id}
                        type="button"
                        onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                        className={cn(
                          'px-3 py-3 text-left text-[10px] font-bold uppercase tracking-widest select-none',
                          canSort ? 'cursor-pointer' : 'cursor-default',
                          isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900',
                        )}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {sortDir ? <span className="ml-1 opacity-70">{sortDir === 'desc' ? '↓' : '↑'}</span>
                          : canSort ? <span className="ml-1 opacity-30">↕</span> : null}
                      </button>
                    )
                  }),
                )}
              </div>
            </div>

            {/* Body */}
            <div className="grid grid-cols-[1.6fr_0.7fr_1.8fr_1fr_1fr_1.1fr_0.9fr]">
              {rows.length === 0 ? (
                <div className={cn('col-span-7 flex flex-col items-center justify-center py-16 gap-2', isDark ? 'text-slate-500' : 'text-slate-500')}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-8 h-8 opacity-40">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
                  </svg>
                  <p className="text-sm font-medium">No cohort data</p>
                  <p className="text-xs opacity-60">Try adjusting filters.</p>
                </div>
              ) : rows.map((row, i) => {
                const isHighP = row.original.oncogrid_priority === 'HIGH_PRIORITY'
                const isDemoGap = row.original.oncogrid_priority === 'DEMOGRAPHIC_GAP'
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setDetailRow(row.original)}
                    className="contents group"
                  >
                    {row.getVisibleCells().map(cell => (
                      <div
                        key={cell.id}
                        className={cn(
                          'px-3 py-3 border-b transition-colors flex items-center',
                          isDark ? 'border-slate-800/80 group-hover:bg-slate-800/50' : 'border-slate-100 group-hover:bg-blue-50/60',
                          i % 2 === 1 ? (isDark ? 'bg-slate-950/50' : 'bg-slate-50/80') : '',
                          isHighP   ? (isDark ? 'border-l-[3px] border-l-red-600'     : 'border-l-[3px] border-l-red-500')    : '',
                          isDemoGap ? (isDark ? 'border-l-[3px] border-l-orange-500'  : 'border-l-[3px] border-l-orange-400') : '',
                        )}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </div>
                    ))}
                  </button>
                )
              })}
            </div>
          </Card>
        </div>
      )}

      {/* Footer */}
      {!loading && !error && rows.length > 0 && (
        <div className={cn('px-5 py-3 border-t text-[11px] flex items-center justify-between', isDark ? 'border-slate-800 text-slate-500' : 'border-slate-200 text-slate-400')}>
          <span>
            <span className={cn('font-mono font-semibold', isDark ? 'text-slate-300' : 'text-slate-700')}>{rows.length}</span>
            {' '}cohort{rows.length !== 1 ? 's' : ''} shown
            {' '}·{' '}
            <span className="text-red-500 font-semibold">{highPriority.length} HIGH PRIORITY</span>
          </span>
          <span className="opacity-60">Click any row for full explanation →</span>
        </div>
      )}

      {/* Detail drawer */}
      <Drawer
        open={detailRow !== null}
        onClose={() => setDetailRow(null)}
        title={detailRow ? `${detailRow.race} · ${detailRow.gender}` : 'Cohort details'}
        theme={theme}
      >
        {detailRow && (
          <div className="flex flex-col gap-4">
            <div className={cn('rounded-lg border p-3', isDark ? 'border-slate-800 bg-slate-900/40' : 'border-slate-200 bg-slate-50')}>
              <div className="flex items-center gap-2 mb-3">
                <PriorityBadge priority={detailRow.oncogrid_priority} />
                {detailRow.is_high_risk_gap && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-orange-600 text-white tracking-wide">M/I TOP 25%</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  ['M/I Ratio', detailRow.mortality_to_incidence_ratio?.toFixed(4) ?? '—'],
                  ['GBC Score', detailRow.high_risk_probability != null ? `${Math.round(detailRow.high_risk_probability * 100)}%` : '—'],
                  ['Incidence rate', detailRow.incidence_rate != null ? `${detailRow.incidence_rate.toFixed(1)} / 100K` : '—'],
                  ['Mortality rate', detailRow.mortality_rate != null ? `${detailRow.mortality_rate.toFixed(1)} / 100K` : '—'],
                  ['Forecast rate', detailRow.avg_forecasted_incidence_rate != null ? `${detailRow.avg_forecasted_incidence_rate.toFixed(1)} / 100K` : '—'],
                  ['Volume tier', detailRow.forecast_growth_category?.replace(/_/g, ' ') ?? '—'],
                ].map(([label, value]) => (
                  <div key={label}>
                    <div className={cn('text-[10px] font-semibold uppercase tracking-widest', isDark ? 'text-slate-400' : 'text-slate-500')}>{label}</div>
                    <div className={cn('mt-1 text-sm font-mono tabular-nums', isDark ? 'text-white' : 'text-slate-900')}>{value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <SectionHeader theme={theme} title="Why flagged" subtitle="Data-driven rationale for this cohort's OncoGrid priority." />
              <div className={cn('mt-2 rounded-lg border p-3 text-xs leading-relaxed', isDark ? 'border-slate-800 bg-slate-900/30 text-slate-200' : 'border-slate-200 bg-white text-slate-700')}>
                {cohortFlagExplanation(detailRow)}
              </div>
            </div>

            <div className={cn('text-xs space-y-1', isDark ? 'text-slate-400' : 'text-slate-500')}>
              <div><span className="font-semibold">State:</span> {detailRow.state}</div>
              <div><span className="font-semibold">Cancer site:</span> {detailRow.cancer_site}</div>
              <div><span className="font-semibold">Model flagged:</span> {detailRow.predicted_high_risk ? 'Yes' : 'No'}</div>
              <div><span className="font-semibold">M/I top-25% flag:</span> {detailRow.is_high_risk_gap ? 'Yes (SDP computed)' : 'No'}</div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  )
}
