export interface OverviewRow {
  cancer_site: string
  oncogrid_priority: string
  avg_forecasted_incidence_rate: number | null
  population: number | null
  projected_patients: number | null
  machines_needed: number | null
}

export interface TopRiskCohort {
  cancer_site: string
  race: string
  gender: string
  oncogrid_priority: string
  high_risk_probability: number | null
  mortality_to_incidence_ratio: number | null
}

export interface OverviewResponse {
  state: string
  cancer_sites: OverviewRow[]
  total_projected_patients: number
  total_machines_needed: number
  high_priority_count: number
  top_risk_cohorts: TopRiskCohort[]
}

export interface StateSummary {
  state: string
  worst_priority: string
  total_machines_needed: number
  high_priority_count: number
}

export interface AllStatesOverviewResponse {
  states: StateSummary[]
}

export async function fetchOverview(state: string): Promise<OverviewResponse | AllStatesOverviewResponse> {
  const res = await fetch(`/api/overview?state=${encodeURIComponent(state)}`)
  if (!res.ok) throw new Error(`Failed to fetch overview for "${state}": ${res.status}`)
  return res.json() as Promise<OverviewResponse | AllStatesOverviewResponse>
}

export async function fetchAllStatesOverview(): Promise<AllStatesOverviewResponse> {
  return fetchOverview('all') as Promise<AllStatesOverviewResponse>
}

export async function fetchStateOverview(state: string): Promise<OverviewResponse> {
  return fetchOverview(state) as Promise<OverviewResponse>
}
