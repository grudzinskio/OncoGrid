export interface CohortRow {
  state: string
  cancer_site: string
  race: string
  gender: string
  predicted_high_risk: boolean | null
  high_risk_probability: number | null
  avg_forecasted_incidence_rate: number | null
  oncogrid_priority: string
}

export interface CohortsResponse {
  state: string
  cancer_site: string
  cohorts: CohortRow[]
}

export async function fetchCohorts(state: string, cancerSite: string): Promise<CohortsResponse> {
  const params = new URLSearchParams({ state, cancer_site: cancerSite })
  const res = await fetch(`/api/cohorts?${params}`)
  if (res.status === 404) {
    // No cohort rows for this state + cancer site combination — return empty gracefully
    return { state, cancer_site: cancerSite, cohorts: [] }
  }
  if (!res.ok) throw new Error(`Failed to fetch cohorts (${res.status})`)
  return res.json() as Promise<CohortsResponse>
}
