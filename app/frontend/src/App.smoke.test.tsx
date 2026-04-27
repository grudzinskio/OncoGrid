import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { vi } from 'vitest'
import { postAllocate } from './api/simulations'

vi.mock('./api/simulations', () => ({
  postAllocate: vi.fn().mockResolvedValue({ sites: [], facilities: [] }),
}))

vi.mock('./api/overview', () => ({
  fetchStateOverview: vi.fn().mockResolvedValue({ cancer_sites: [] }),
}))

vi.mock('./components/USMap', () => ({
  default: () => <div>Mock Map View</div>,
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
  default: () => <div>Mock Agent Chat</div>,
}))

describe('App smoke tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders core navigation controls', async () => {
    render(<App />)

    expect(screen.getByRole('button', { name: 'Map' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cohorts' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Planner' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Forecast' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agent' })).toBeInTheDocument()

    await waitFor(() => {
      expect(postAllocate).toHaveBeenCalled()
    })
  })

  it('navigates between core views', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitFor(() => {
      expect(postAllocate).toHaveBeenCalled()
    })

    expect(screen.getByText('Mock Map View')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cohorts' }))
    expect(screen.getByText('Mock Cohorts Landing')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Planner' }))
    expect(screen.getByText('Mock Resource Planner')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Forecast' }))
    expect(screen.getByText('Mock Forecast View')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Agent' }))
    expect(screen.getByText('Mock Agent Chat')).toBeInTheDocument()
  })
})
