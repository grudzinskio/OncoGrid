import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { vi } from 'vitest'

const getStateOverview = vi.fn().mockResolvedValue({
  state: 'Florida',
  cancer_sites: [{ cancer_site: 'Lung and Bronchus' }],
  total_projected_patients: 100,
  total_machines_needed: 3,
  high_priority_count: 2,
  top_risk_cohorts: [],
})

const getCohorts = vi.fn().mockResolvedValue({ state: 'Florida', cancer_site: 'Lung and Bronchus', cohorts: [] })
const warmCohortsForState = vi.fn()

vi.mock('./data/DemoDataProvider', () => ({
  useDemoData: () => ({
    preloadStatus: { mapReady: true, errors: [] },
    states: ['Florida', 'Texas'],
    allStatesOverview: { states: [] },
    defaultAllocation: { sites: [], facilities: [], total_machines: 300, weights: {}, n_requested: 48 },
    forecastFilters: null,
    defaultForecastSeries: null,
    getStateOverview,
    peekStateOverview: vi.fn().mockReturnValue(null),
    getCohorts,
    peekCohorts: vi.fn().mockReturnValue(null),
    getForecastFilters: vi.fn().mockResolvedValue({ states: ['Florida'], cancer_sites: ['All Cancer Sites Combined'], genders: ['Male and Female'] }),
    getForecastSeries: vi.fn().mockResolvedValue({ state: 'Florida', cancer_site: 'All Cancer Sites Combined', gender: 'Male and Female', best_model: 'demo', mae: 0, cluster_id: null, data_points: [] }),
    warmCohortsForState,
    rerunAllocation: vi.fn().mockResolvedValue({ sites: [], facilities: [], total_machines: 300, weights: {}, n_requested: 48 }),
  }),
}))

vi.mock('./components/USMap', () => ({
  default: ({ onStateClick }: { onStateClick: (state: string) => void }) => (
    <button type="button" onClick={() => onStateClick('Florida')}>Mock Map View</button>
  ),
}))

vi.mock('./components/CohortsLanding', () => ({
  default: () => <div>Mock Cohorts Landing</div>,
}))

vi.mock('./components/CohortDrillDown', () => ({
  default: () => <div>Mock Cohort Drilldown</div>,
}))

vi.mock('./components/ResourcePlanner', () => ({
  default: () => <div>Mock Resource Planner</div>,
}))

vi.mock('./components/ForecastView', () => ({
  default: () => <div>Mock Forecast View</div>,
}))

vi.mock('./components/AgentChat', () => ({
  default: ({ context }: { context?: { selected_state?: string | null } }) => (
    <div>Mock Agent Chat {context?.selected_state}</div>
  ),
}))

describe('App smoke tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders core navigation controls without a standalone agent page', () => {
    render(<App />)

    expect(screen.getByRole('button', { name: 'Map' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cohorts' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Planner' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Forecast' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agent' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agent', hidden: true })).toBeInTheDocument()
  })

  it('navigates between core views', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.getByText('Mock Map View')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cohorts' }))
    expect(screen.getByText('Mock Cohorts Landing')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Planner' }))
    expect(screen.getByText('Mock Resource Planner')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Forecast' }))
    expect(screen.getByText('Mock Forecast View')).toBeInTheDocument()
  })

  it('opens the docked agent on the map with selected-state context', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByText('Mock Map View'))
    await waitFor(() => expect(getStateOverview).toHaveBeenCalledWith('Florida'))
    await user.click(screen.getByRole('button', { name: 'Agent' }))

    expect(screen.getByText('Mock Agent Chat Florida')).toBeInTheDocument()
    expect(warmCohortsForState).toHaveBeenCalled()
  })
})

