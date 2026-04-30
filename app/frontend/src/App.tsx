import { useCallback, useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { MessageCircle, X } from 'lucide-react'
import Layout from './components/Layout'
import USMap from './components/USMap'
import StatePanel from './components/StatePanel'
import CohortDrillDown from './components/CohortDrillDown'
import CohortsLanding from './components/CohortsLanding'
import ResourcePlanner from './components/ResourcePlanner'
import ForecastView from './components/ForecastView'
import AgentChat from './components/AgentChat'
import { type NavView } from './components/LeftNav'
import { type OverviewResponse } from './api/overview'
import { type AllocatedSite, type AllocationResponse, type FacilityLocation } from './api/simulations'
import { useDemoData } from './data/DemoDataProvider'
import { cn } from './utils/cn'

type MapMetric = 'highPriority' | 'machines' | 'worstPriority'
const SLIDE_AGENT_PROMPT = 'We have one mobile screening unit to deploy in Tennessee next quarter. For lung cancer, which cohort should we prioritize first, why, and what policy-backed actions should we attach to the rollout?'
const AGENT_MIN_WIDTH = 384
const AGENT_MAX_WIDTH = 880
const STATE_PANEL_WIDTH_PX = 448

function clampAgentWidth(width: number) {
  const viewportMax = Math.max(AGENT_MIN_WIDTH, window.innerWidth - 112)
  return Math.min(Math.max(width, AGENT_MIN_WIDTH), Math.min(AGENT_MAX_WIDTH, viewportMax))
}

export default function App() {
  const demoData = useDemoData()
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('frontend-theme')
    return saved === 'light' ? 'light' : 'dark'
  })
  const [activeView, setActiveView] = useState<NavView>('map')
  const [selectedState, setSelectedState] = useState<string | null>(null)
  const [selectedCancerSite, setSelectedCancerSite] = useState<string | null>(null)
  const [rightPanelOpen, setRightPanelOpen] = useState(false)
  const [stateOverview, setStateOverview] = useState<OverviewResponse | null>(null)
  const [overviewLoading, setOverviewLoading] = useState(false)
  const [allocatedSites, setAllocatedSites] = useState<AllocatedSite[]>([])
  const [facilityLocations, setFacilityLocations] = useState<FacilityLocation[]>([])
  const [allocationResult, setAllocationResult] = useState<AllocationResponse | null>(null)
  const [agentOpen, setAgentOpen] = useState(false)
  const [agentTestMode, setAgentTestMode] = useState(false)
  const [agentDraftPrompt, setAgentDraftPrompt] = useState<string | null>(null)
  const [agentWidth, setAgentWidth] = useState(544)
  const [mapMetric, setMapMetric] = useState<MapMetric>('highPriority')

  const handleSimulationResult = useCallback((sites: AllocatedSite[], facilities: FacilityLocation[], result?: AllocationResponse) => {
    setAllocatedSites(sites)
    setFacilityLocations(facilities)
    if (result) setAllocationResult(result)
  }, [])

  useEffect(() => {
    if (!demoData.defaultAllocation) return
    setAllocationResult(demoData.defaultAllocation)
    setAllocatedSites(demoData.defaultAllocation.sites)
    setFacilityLocations(demoData.defaultAllocation.facilities)
  }, [demoData.defaultAllocation])

  useEffect(() => {
    localStorage.setItem('frontend-theme', theme)
  }, [theme])

  useEffect(() => {
    const onResize = () => setAgentWidth(width => clampAgentWidth(width))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const handleToggleTheme = useCallback(() => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'))
  }, [])

  const handleStateClick = useCallback(async (state: string) => {
    setSelectedState(state)
    setRightPanelOpen(true)
    setActiveView('map')
    setSelectedCancerSite(null)

    const cached = demoData.peekStateOverview(state)
    if (cached) {
      setStateOverview(cached)
      setOverviewLoading(false)
      demoData.warmCohortsForState(state, cached.cancer_sites.map(site => site.cancer_site))
      return
    }

    setOverviewLoading(true)
    try {
      const data = await demoData.getStateOverview(state)
      setStateOverview(data)
      demoData.warmCohortsForState(state, data.cancer_sites.map(site => site.cancer_site))
    } catch (e) {
      console.error(e)
    } finally {
      setOverviewLoading(false)
    }
  }, [demoData])

  const handleCancerSiteClick = useCallback((site: string) => {
    setSelectedCancerSite(site)
    setActiveView('cohorts')
    setRightPanelOpen(false)
    if (selectedState) void demoData.getCohorts(selectedState, site).catch(console.error)
  }, [demoData, selectedState])

  const handleOpenCohorts = useCallback((state: string, site: string) => {
    setSelectedState(state)
    setSelectedCancerSite(site)
    setActiveView('cohorts')
    setRightPanelOpen(false)
    void demoData.getCohorts(state, site).catch(console.error)
  }, [demoData])

  const handleClosePanel = useCallback(() => {
    setRightPanelOpen(false)
    setSelectedState(null)
    setStateOverview(null)
    setSelectedCancerSite(null)
  }, [])

  const handleBackToMap = useCallback(() => {
    setActiveView('map')
    setSelectedCancerSite(null)
    if (selectedState) setRightPanelOpen(true)
  }, [selectedState])

  const handleNavigate = useCallback((view: NavView) => {
    setActiveView(view)
    if (view !== 'map' && view !== 'cohorts') {
      setRightPanelOpen(false)
    }
    if (view === 'map') {
      setSelectedCancerSite(null)
      if (selectedState) setRightPanelOpen(true)
    }
  }, [selectedState])

  const handleLoadAgentPrompt = useCallback(() => {
    setAgentDraftPrompt(`${SLIDE_AGENT_PROMPT} `)
    setTimeout(() => setAgentDraftPrompt(SLIDE_AGENT_PROMPT), 0)
    setAgentOpen(true)
    setActiveView('map')
  }, [])

  const handleAgentResizeStart = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()

    const resize = (event: PointerEvent) => {
      setAgentWidth(clampAgentWidth(window.innerWidth - event.clientX - 16))
    }
    const stopResize = () => {
      window.removeEventListener('pointermove', resize)
      window.removeEventListener('pointerup', stopResize)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.body.style.cursor = 'ew-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', resize)
    window.addEventListener('pointerup', stopResize)
    resize(e.nativeEvent)
  }, [])

  const agentContext = useMemo(() => {
    const allocationStates = new Set(allocatedSites.map(site => site.state))
    return {
      selected_state: selectedState,
      selected_cancer_site: selectedCancerSite,
      map_metric: mapMetric,
      state_summary: stateOverview ? {
        total_projected_patients: stateOverview.total_projected_patients,
        total_machines_needed: stateOverview.total_machines_needed,
        high_priority_count: stateOverview.high_priority_count,
        top_cancer_sites: stateOverview.cancer_sites.slice(0, 5).map(site => site.cancer_site),
      } : null,
      allocation_summary: {
        sites: allocatedSites.length,
        states: allocationStates.size,
        facilities: facilityLocations.length,
        total_machines: allocationResult?.total_machines ?? allocatedSites.reduce((sum, site) => sum + site.machines_allocated, 0),
      },
    }
  }, [allocatedSites, allocationResult, facilityLocations.length, mapMetric, selectedCancerSite, selectedState, stateOverview])

  const rightPanelContent = (() => {
    if (overviewLoading) {
      return (
        <div className="flex items-center justify-center h-32 text-slate-500 text-sm">
          Loading {selectedState}...
        </div>
      )
    }
    if (stateOverview) {
      return (
        <StatePanel
          overview={stateOverview}
          onCancerSiteClick={handleCancerSiteClick}
          theme={theme}
        />
      )
    }
    return null
  })()

  const showRightPanel = activeView === 'map' && rightPanelOpen && selectedState !== null
  const agentRightOffset = showRightPanel ? STATE_PANEL_WIDTH_PX + 24 : 16
  const isDark = theme === 'dark'

  useEffect(() => {
    if (activeView !== 'map') return

    const resizeMap = () => window.dispatchEvent(new Event('resize'))
    const firstFrame = window.requestAnimationFrame(resizeMap)
    const secondFrame = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(resizeMap)
    })

    return () => {
      window.cancelAnimationFrame(firstFrame)
      window.cancelAnimationFrame(secondFrame)
    }
  }, [activeView, showRightPanel])

  return (
    <Layout
      activeView={activeView}
      onNavigate={handleNavigate}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      rightPanelOpen={showRightPanel}
      onClosePanel={handleClosePanel}
      rightPanelContent={rightPanelContent}
      selectedState={selectedState}
      agentTestMode={agentTestMode}
      onToggleAgentTestMode={() => setAgentTestMode(v => !v)}
      onLoadAgentPrompt={handleLoadAgentPrompt}
    >
      <div className={`absolute inset-0 ${activeView === 'map' || activeView === 'cohorts' ? 'block' : 'hidden'}`}>
        <div className={`absolute inset-0 ${activeView === 'cohorts' ? 'invisible' : 'visible'}`}>
          <USMap
            selectedState={selectedState}
            onStateClick={handleStateClick}
            theme={theme}
            allocatedSites={allocatedSites}
            facilityLocations={facilityLocations}
            allStatesOverview={demoData.allStatesOverview}
            metric={mapMetric}
            onMetricChange={setMapMetric}
          />
          {activeView === 'map' && (
            <>
              <button
                type="button"
                onClick={() => setAgentOpen(open => !open)}
                className={cn(
                  'absolute top-4 z-30 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold shadow-lg transition-colors',
                  isDark
                    ? 'border-sky-800/70 bg-slate-950/90 text-sky-100 hover:bg-sky-950'
                    : 'border-sky-200 bg-white/95 text-sky-800 hover:bg-sky-50',
                )}
                style={{ right: agentRightOffset }}
              >
                {agentOpen ? <X className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}
                Agent
              </button>
              <div
                aria-hidden={!agentOpen}
                className={cn(
                  'absolute top-16 bottom-4 z-30 overflow-hidden rounded-lg border shadow-2xl transition-all duration-200',
                  agentOpen ? 'visible translate-x-0 opacity-100 pointer-events-auto' : 'invisible opacity-0 pointer-events-none',
                  isDark ? 'border-sky-900/70 bg-[#07101d]' : 'border-slate-200 bg-white',
                )}
                style={{ width: agentWidth, right: agentRightOffset }}
              >
                <div
                  role="separator"
                  aria-orientation="vertical"
                  title="Drag left or right to resize agent panel"
                  onPointerDown={handleAgentResizeStart}
                  className={cn(
                    'absolute left-0 top-0 bottom-0 z-40 w-2 cursor-ew-resize transition-colors',
                    isDark ? 'hover:bg-sky-500/25' : 'hover:bg-sky-300/35',
                  )}
                >
                  <div
                    className={cn(
                      'absolute left-1 top-1/2 h-16 w-0.5 -translate-y-1/2 rounded-full',
                      isDark ? 'bg-sky-500/40' : 'bg-sky-400/50',
                    )}
                  />
                </div>
                <AgentChat theme={theme} context={agentContext} compact testMode={agentTestMode} draftPrompt={agentDraftPrompt} />
              </div>
              {!demoData.preloadStatus.mapReady && (
                <div className={cn('absolute left-4 top-4 z-20 rounded-lg border px-3 py-2 text-xs shadow-lg', isDark ? 'border-slate-700 bg-slate-950/85 text-slate-400' : 'border-slate-200 bg-white/90 text-slate-500')}>
                  Warming demo data...
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {activeView === 'cohorts' && selectedState && selectedCancerSite && (
        <div className={`absolute inset-0 overflow-auto panel-scroll ${theme === 'dark' ? 'bg-surface-1' : 'bg-slate-100'}`}>
          <CohortDrillDown
            state={selectedState}
            cancerSite={selectedCancerSite}
            onBack={handleBackToMap}
            theme={theme}
          />
        </div>
      )}
      {activeView === 'cohorts' && (!selectedState || !selectedCancerSite) && (
        <CohortsLanding
          theme={theme}
          onOpen={handleOpenCohorts}
        />
      )}

      {activeView === 'planner' && (
        <div className={`absolute inset-0 overflow-auto panel-scroll ${theme === 'dark' ? 'bg-surface-1' : 'bg-slate-100'}`}>
          <ResourcePlanner
            theme={theme}
            onSimulationResult={handleSimulationResult}
            preferredState={selectedState}
          />
        </div>
      )}

      {activeView === 'forecast' && (
        <div className={`absolute inset-0 overflow-auto panel-scroll ${theme === 'dark' ? 'bg-surface-1' : 'bg-slate-100'}`}>
          <ForecastView
            theme={theme}
            preferredState={selectedState}
            preferredCancerSite={selectedCancerSite}
          />
        </div>
      )}
    </Layout>
  )
}
