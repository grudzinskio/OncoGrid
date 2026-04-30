import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { fetchCohorts, type CohortsResponse } from '../api/cohorts'
import {
  fetchForecastFilters,
  fetchForecastSeries,
  type ForecastFilters,
  type ForecastSeries,
} from '../api/forecasts'
import {
  fetchAllStatesOverview,
  fetchStateOverview,
  type AllStatesOverviewResponse,
  type OverviewResponse,
} from '../api/overview'
import { postAllocate, type AllocationResponse } from '../api/simulations'
import { fetchStates } from '../api/states'

const DEFAULT_ALLOCATION = { w_vol: 0.33, w_disp: 0.33, w_dist: 0.34, n_sites: 48, total_machines: 300 }
const DEMO_FORECAST_STATES = ['Tennessee', 'Illinois']
const DEMO_FORECAST_SITE_HINT = 'lung'
const DEMO_FORECAST_GENDER = 'Male and Female'

interface PreloadStatus {
  started: boolean
  statesReady: boolean
  mapReady: boolean
  allocationReady: boolean
  forecastReady: boolean
  stateOverviewCount: number
  errors: string[]
}

interface DemoDataContextValue {
  preloadStatus: PreloadStatus
  states: string[]
  allStatesOverview: AllStatesOverviewResponse | null
  defaultAllocation: AllocationResponse | null
  forecastFilters: ForecastFilters | null
  defaultForecastSeries: ForecastSeries | null
  getStateOverview: (state: string) => Promise<OverviewResponse>
  peekStateOverview: (state: string) => OverviewResponse | null
  getCohorts: (state: string, cancerSite: string) => Promise<CohortsResponse>
  peekCohorts: (state: string, cancerSite: string) => CohortsResponse | null
  getForecastFilters: () => Promise<ForecastFilters>
  getForecastSeries: (state: string, cancerSite: string, gender: string) => Promise<ForecastSeries>
  warmCohortsForState: (state: string, cancerSites: string[]) => void
  rerunAllocation: (params: typeof DEFAULT_ALLOCATION) => Promise<AllocationResponse>
}

const DemoDataContext = createContext<DemoDataContextValue | null>(null)

const cohortKey = (state: string, cancerSite: string) => `${state}::${cancerSite}`
const forecastKey = (state: string, cancerSite: string, gender: string) => `${state}::${cancerSite}::${gender}`

export function DemoDataProvider({ children }: { children: ReactNode }) {
  const [states, setStates] = useState<string[]>([])
  const [allStatesOverview, setAllStatesOverview] = useState<AllStatesOverviewResponse | null>(null)
  const [defaultAllocation, setDefaultAllocation] = useState<AllocationResponse | null>(null)
  const [forecastFilters, setForecastFilters] = useState<ForecastFilters | null>(null)
  const [defaultForecastSeries, setDefaultForecastSeries] = useState<ForecastSeries | null>(null)
  const [preloadStatus, setPreloadStatus] = useState<PreloadStatus>({
    started: false,
    statesReady: false,
    mapReady: false,
    allocationReady: false,
    forecastReady: false,
    stateOverviewCount: 0,
    errors: [],
  })

  const stateOverviewCache = useRef(new Map<string, OverviewResponse>())
  const stateOverviewPromises = useRef(new Map<string, Promise<OverviewResponse>>())
  const cohortCache = useRef(new Map<string, CohortsResponse>())
  const cohortPromises = useRef(new Map<string, Promise<CohortsResponse>>())
  const forecastCache = useRef(new Map<string, ForecastSeries>())
  const forecastPromises = useRef(new Map<string, Promise<ForecastSeries>>())
  const forecastFiltersPromise = useRef<Promise<ForecastFilters> | null>(null)
  const allocationPromises = useRef(new Map<string, Promise<AllocationResponse>>())
  const bootStarted = useRef(false)

  const recordError = useCallback((label: string, error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    setPreloadStatus(prev => ({ ...prev, errors: [...prev.errors, `${label}: ${message}`].slice(-5) }))
  }, [])

  const getStateOverview = useCallback((state: string) => {
    const cached = stateOverviewCache.current.get(state)
    if (cached) return Promise.resolve(cached)

    const existing = stateOverviewPromises.current.get(state)
    if (existing) return existing

    const promise = fetchStateOverview(state).then(data => {
      stateOverviewCache.current.set(state, data)
      setPreloadStatus(prev => ({ ...prev, stateOverviewCount: stateOverviewCache.current.size }))
      return data
    }).finally(() => {
      stateOverviewPromises.current.delete(state)
    })
    stateOverviewPromises.current.set(state, promise)
    return promise
  }, [])

  const getCohorts = useCallback((state: string, cancerSite: string) => {
    const key = cohortKey(state, cancerSite)
    const cached = cohortCache.current.get(key)
    if (cached) return Promise.resolve(cached)

    const existing = cohortPromises.current.get(key)
    if (existing) return existing

    const promise = fetchCohorts(state, cancerSite).then(data => {
      cohortCache.current.set(key, data)
      return data
    }).finally(() => {
      cohortPromises.current.delete(key)
    })
    cohortPromises.current.set(key, promise)
    return promise
  }, [])

  const getForecastFilters = useCallback(() => {
    if (forecastFilters) return Promise.resolve(forecastFilters)
    if (forecastFiltersPromise.current) return forecastFiltersPromise.current
    const promise = fetchForecastFilters().then(data => {
      setForecastFilters(data)
      return data
    }).finally(() => {
      forecastFiltersPromise.current = null
    })
    forecastFiltersPromise.current = promise
    return promise
  }, [forecastFilters])

  const getForecastSeries = useCallback((state: string, cancerSite: string, gender: string) => {
    const key = forecastKey(state, cancerSite, gender)
    const cached = forecastCache.current.get(key)
    if (cached) return Promise.resolve(cached)

    const existing = forecastPromises.current.get(key)
    if (existing) return existing

    const promise = fetchForecastSeries(state, cancerSite, gender).then(data => {
      forecastCache.current.set(key, data)
      return data
    }).finally(() => {
      forecastPromises.current.delete(key)
    })
    forecastPromises.current.set(key, promise)
    return promise
  }, [])

  const rerunAllocation = useCallback((params: typeof DEFAULT_ALLOCATION) => {
    const key = JSON.stringify(params)
    const existing = allocationPromises.current.get(key)
    if (existing) return existing

    const promise = postAllocate(params).then(data => {
      if (key === JSON.stringify(DEFAULT_ALLOCATION)) {
        setDefaultAllocation(data)
        setPreloadStatus(prev => ({ ...prev, allocationReady: true }))
      }
      return data
    }).finally(() => {
      allocationPromises.current.delete(key)
    })
    allocationPromises.current.set(key, promise)
    return promise
  }, [])

  const warmCohortsForState = useCallback((state: string, cancerSites: string[]) => {
    cancerSites.slice(0, 4).forEach(site => {
      void getCohorts(state, site).catch(error => recordError(`cohorts ${state}/${site}`, error))
    })
  }, [getCohorts, recordError])

  useEffect(() => {
    if (bootStarted.current) return
    bootStarted.current = true
    setPreloadStatus(prev => ({ ...prev, started: true }))

    const statesPromise = fetchStates()
      .then(data => {
        setStates(data.states)
        setPreloadStatus(prev => ({ ...prev, statesReady: true }))
        return data.states
      })
      .catch(error => {
        recordError('states', error)
        return []
      })

    void fetchAllStatesOverview()
      .then(data => {
        setAllStatesOverview(data)
        setPreloadStatus(prev => ({ ...prev, mapReady: true }))
      })
      .catch(error => recordError('map overview', error))

    void rerunAllocation(DEFAULT_ALLOCATION)
      .catch(error => recordError('default allocation', error))

    void getForecastFilters()
      .then(filters => {
        const state = filters.states.includes(DEMO_FORECAST_STATES[0]) ? DEMO_FORECAST_STATES[0] : filters.states[0]
        const site = filters.cancer_sites.find(s => s.toLowerCase().includes(DEMO_FORECAST_SITE_HINT)) ?? filters.cancer_sites[0]
        const gender = filters.genders.includes(DEMO_FORECAST_GENDER) ? DEMO_FORECAST_GENDER : filters.genders[0]
        if (!state || !site || !gender) return null
        const demoStates = DEMO_FORECAST_STATES.filter(s => filters.states.includes(s))
        return Promise.all([
          getForecastSeries(state, site, gender),
          ...demoStates.filter(s => s !== state).map(s => getForecastSeries(s, site, gender)),
        ]).then(([series]) => {
          setDefaultForecastSeries(series)
          setPreloadStatus(prev => ({ ...prev, forecastReady: true }))
          return series
        })
      })
      .catch(error => recordError('forecast defaults', error))

    void statesPromise.then(stateNames => {
      stateNames.forEach(state => {
        void getStateOverview(state).catch(error => recordError(`overview ${state}`, error))
      })
    })
  }, [getForecastFilters, getForecastSeries, getStateOverview, recordError, rerunAllocation])

  const value = useMemo<DemoDataContextValue>(() => ({
    preloadStatus,
    states,
    allStatesOverview,
    defaultAllocation,
    forecastFilters,
    defaultForecastSeries,
    getStateOverview,
    peekStateOverview: state => stateOverviewCache.current.get(state) ?? null,
    getCohorts,
    peekCohorts: (state, cancerSite) => cohortCache.current.get(cohortKey(state, cancerSite)) ?? null,
    getForecastFilters,
    getForecastSeries,
    warmCohortsForState,
    rerunAllocation,
  }), [
    allStatesOverview,
    defaultAllocation,
    forecastFilters,
    defaultForecastSeries,
    getCohorts,
    getForecastFilters,
    getForecastSeries,
    getStateOverview,
    preloadStatus,
    rerunAllocation,
    states,
    warmCohortsForState,
  ])

  return <DemoDataContext.Provider value={value}>{children}</DemoDataContext.Provider>
}

export function useDemoData() {
  const ctx = useContext(DemoDataContext)
  if (!ctx) throw new Error('useDemoData must be used inside DemoDataProvider')
  return ctx
}
