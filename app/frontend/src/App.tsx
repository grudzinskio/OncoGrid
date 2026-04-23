import { useState, useCallback, useEffect } from 'react'
import Layout from './components/Layout'
import USMap from './components/USMap'
import StatePanel from './components/StatePanel'
import CohortDrillDown from './components/CohortDrillDown'
import CohortsLanding from './components/CohortsLanding'
import ResourcePlanner from './components/ResourcePlanner'
import ForecastView from './components/ForecastView'
import AgentChat from './components/AgentChat'
import { type NavView } from './components/LeftNav'
import { fetchStateOverview, type OverviewResponse } from './api/overview'
import { postAllocate, type AllocatedSite, type FacilityLocation } from './api/simulations'

export default function App() {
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

  const handleSimulationResult = useCallback((sites: AllocatedSite[], facilities: FacilityLocation[]) => {
    setAllocatedSites(sites)
    setFacilityLocations(facilities)
  }, [])

  // Pre-run the allocation on mount with balanced default weights so the
  // map shows facility dots and recommended machine placements immediately.
  useEffect(() => {
    postAllocate({ w_vol: 0.33, w_disp: 0.33, w_dist: 0.34, n_sites: 48, total_machines: 300 })
      .then(result => {
        setAllocatedSites(result.sites)
        setFacilityLocations(result.facilities)
      })
      .catch(console.error)
  }, [])

  useEffect(() => {
    localStorage.setItem('frontend-theme', theme)
  }, [theme])

  const handleToggleTheme = useCallback(() => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'))
  }, [])

  const handleStateClick = useCallback(async (state: string) => {
    setSelectedState(state)
    setRightPanelOpen(true)
    setActiveView('map')
    setSelectedCancerSite(null)
    setOverviewLoading(true)
    try {
      const data = await fetchStateOverview(state)
      setStateOverview(data)
    } catch (e) {
      console.error(e)
    } finally {
      setOverviewLoading(false)
    }
  }, [])

  const handleCancerSiteClick = useCallback((site: string) => {
    setSelectedCancerSite(site)
    setActiveView('cohorts')
    setRightPanelOpen(false)
  }, [])

  const handleOpenCohorts = useCallback((state: string, site: string) => {
    setSelectedState(state)
    setSelectedCancerSite(site)
    setActiveView('cohorts')
    setRightPanelOpen(false)
  }, [])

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

  const rightPanelContent = (() => {
    if (overviewLoading) {
      return (
        <div className="flex items-center justify-center h-32 text-slate-500 text-sm">
          Loading {selectedState}…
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
    >
      {/* Map — always mounted, hidden when another view is active */}
      <div className={`absolute inset-0 ${activeView === 'map' || activeView === 'cohorts' ? 'block' : 'hidden'}`}>
        <div className={`absolute inset-0 ${activeView === 'cohorts' ? 'invisible' : 'visible'}`}>
          <USMap
            selectedState={selectedState}
            onStateClick={handleStateClick}
            theme={theme}
            allocatedSites={allocatedSites}
            facilityLocations={facilityLocations}
          />
        </div>
      </div>

      {/* Cohort Drill-Down */}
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

      {/* Resource Planner */}
      {activeView === 'planner' && (
        <div className={`absolute inset-0 overflow-auto panel-scroll ${theme === 'dark' ? 'bg-surface-1' : 'bg-slate-100'}`}>
          <ResourcePlanner theme={theme} onSimulationResult={handleSimulationResult} />
        </div>
      )}

      {/* Forecast */}
      {activeView === 'forecast' && (
        <div className={`absolute inset-0 overflow-auto panel-scroll ${theme === 'dark' ? 'bg-surface-1' : 'bg-slate-100'}`}>
          <ForecastView theme={theme} />
        </div>
      )}

      {/* AI Agent — Model Serving + UC + Vector Search */}
      {activeView === 'agent' && (
        <div className={`absolute inset-0 overflow-auto panel-scroll ${theme === 'dark' ? 'bg-surface-1' : 'bg-slate-100'}`}>
          <AgentChat theme={theme} />
        </div>
      )}
    </Layout>
  )
}
