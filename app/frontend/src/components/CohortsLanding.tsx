import { useEffect, useMemo, useState } from 'react'
import { fetchStates } from '../api/states'
import { fetchStateOverview } from '../api/overview'
import Card from './shared/Card'
import SectionHeader from './shared/SectionHeader'
import Button from './shared/Button'
import { cn } from '../utils/cn'

export default function CohortsLanding({
  theme,
  onOpen,
}: {
  theme: 'dark' | 'light'
  onOpen: (state: string, cancerSite: string) => void
}) {
  const isDark = theme === 'dark'
  const [states, setStates] = useState<string[]>([])
  const [stateValue, setStateValue] = useState('')
  const [siteValue, setSiteValue] = useState('')
  const [sites, setSites] = useState<string[]>([])
  const [loadingStates, setLoadingStates] = useState(true)
  const [loadingSites, setLoadingSites] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoadingStates(true)
    fetchStates()
      .then(r => setStates(r.states))
      .catch(e => setError(String(e)))
      .finally(() => setLoadingStates(false))
  }, [])

  useEffect(() => {
    if (!stateValue) {
      setSites([])
      setSiteValue('')
      return
    }
    setLoadingSites(true)
    fetchStateOverview(stateValue)
      .then(r => {
        const list = r.cancer_sites.map(s => s.cancer_site)
        setSites(list)
        setSiteValue(list[0] ?? '')
      })
      .catch(e => setError(String(e)))
      .finally(() => setLoadingSites(false))
  }, [stateValue])

  const canOpen = !!stateValue && !!siteValue && !loadingStates && !loadingSites

  const stateOptions = useMemo(() => {
    return [...states].sort((a, b) => a.localeCompare(b))
  }, [states])

  return (
    <div className={cn('absolute inset-0 overflow-auto', isDark ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-900')}>
      <div className="max-w-3xl mx-auto px-6 py-10">
        <SectionHeader
          theme={theme}
          title="Cohorts"
          subtitle="Choose a state and cancer site to open the demographic risk cohort drill-down."
        />

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card theme={theme} className="p-4">
            <SectionHeader theme={theme} title="Selection" subtitle="This matches the map → state panel → site workflow." />
            <div className="mt-4 space-y-3">
              <div>
                <div className={cn('text-[10px] font-semibold uppercase tracking-widest mb-1.5', isDark ? 'text-slate-400' : 'text-slate-500')}>
                  State
                </div>
                <select
                  value={stateValue}
                  onChange={e => setStateValue(e.target.value)}
                  aria-label="Select state"
                  className={cn(
                    'w-full rounded-md border px-3 py-2 text-xs outline-none',
                    isDark ? 'border-slate-700 bg-slate-950 text-slate-200' : 'border-slate-300 bg-white text-slate-700',
                  )}
                >
                  <option value="" disabled>
                    {loadingStates ? 'Loading states…' : 'Select a state'}
                  </option>
                  {stateOptions.map(s => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className={cn('text-[10px] font-semibold uppercase tracking-widest mb-1.5', isDark ? 'text-slate-400' : 'text-slate-500')}>
                  Cancer site
                </div>
                <select
                  value={siteValue}
                  onChange={e => setSiteValue(e.target.value)}
                  aria-label="Select cancer site"
                  disabled={!stateValue || loadingSites}
                  className={cn(
                    'w-full rounded-md border px-3 py-2 text-xs outline-none disabled:opacity-60',
                    isDark ? 'border-slate-700 bg-slate-950 text-slate-200' : 'border-slate-300 bg-white text-slate-700',
                  )}
                >
                  <option value="" disabled>
                    {!stateValue ? 'Select a state first' : loadingSites ? 'Loading sites…' : 'Select a site'}
                  </option>
                  {sites.map(s => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2">
                <Button theme={theme} variant="primary" onClick={() => onOpen(stateValue, siteValue)} disabled={!canOpen}>
                  Open cohort drill-down
                </Button>
              </div>
            </div>
          </Card>

          <Card theme={theme} className="p-4">
            <SectionHeader theme={theme} title="What you’ll see" subtitle="Clinical-style analysis of demographic cohorts." />
            <ul className={cn('mt-4 text-xs space-y-2', isDark ? 'text-slate-300' : 'text-slate-600')}>
              <li><span className="font-semibold">Summary KPIs</span> (total cohorts, HIGH PRIORITY, median risk)</li>
              <li><span className="font-semibold">Distributions</span> (priority mix + risk histogram)</li>
              <li><span className="font-semibold">Interactive table</span> with sorting and a details drawer</li>
            </ul>
            {error && (
              <div className={cn('mt-4 rounded-lg border p-3 text-xs', isDark ? 'border-red-900/40 bg-red-950/30 text-red-300' : 'border-red-200 bg-red-50 text-red-700')}>
                {error}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}

