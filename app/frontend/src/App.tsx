import { useState, useCallback } from 'react'
import Layout from './components/Layout'
import USMap from './components/USMap'
import StatePanel from './components/StatePanel'
import CohortDrillDown from './components/CohortDrillDown'
import ResourcePlanner from './components/ResourcePlanner'
import ForecastView from './components/ForecastView'
import { type NavView } from './components/LeftNav'
import { fetchStateOverview, type OverviewResponse } from './api/overview'

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('map')
  const [selectedState, setSelectedState] = useState<string | null>(null)
  const [selectedCancerSite, setSelectedCancerSite] = useState<string | null>(null)
  const [rightPanelOpen, setRightPanelOpen] = useState(false)
  const [stateOverview, setStateOverview] = useState<OverviewResponse | null>(null)
  const [overviewLoading, setOverviewLoading] = useState(false)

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
        />
      )
    }
    return null
  })()

  return (
    <Layout
      activeView={activeView}
      onNavigate={handleNavigate}
      rightPanelOpen={rightPanelOpen}
      onClosePanel={handleClosePanel}
      rightPanelContent={rightPanelContent}
    >
      {/* Map — always mounted, hidden when another view is active */}
      <div className={`absolute inset-0 ${activeView === 'map' || activeView === 'cohorts' ? 'block' : 'hidden'}`}>
        <div className={`absolute inset-0 ${activeView === 'cohorts' ? 'invisible' : 'visible'}`}>
          <USMap selectedState={selectedState} onStateClick={handleStateClick} />
        </div>
      </div>

      {/* Cohort Drill-Down */}
      {activeView === 'cohorts' && selectedState && selectedCancerSite && (
        <div className="absolute inset-0 bg-slate-950 overflow-auto">
          <CohortDrillDown
            state={selectedState}
            cancerSite={selectedCancerSite}
            onBack={handleBackToMap}
          />
        </div>
      )}
      {activeView === 'cohorts' && (!selectedState || !selectedCancerSite) && (
        <div className="absolute inset-0 flex items-center justify-center text-slate-500 text-sm">
          Select a state and cancer site from the map to drill down.
        </div>
      )}

      {/* Resource Planner */}
      {activeView === 'planner' && (
        <div className="absolute inset-0 bg-slate-950 overflow-auto">
          <ResourcePlanner />
        </div>
      )}

      {/* Forecast */}
      {activeView === 'forecast' && (
        <div className="absolute inset-0 bg-slate-950 overflow-auto">
          <ForecastView />
        </div>
      )}
    </Layout>
  )
}
