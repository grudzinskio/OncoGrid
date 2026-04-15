export interface ForecastPoint {
  year: number
  age_adjusted_rate: number
  rate_lower: number | null
  rate_upper: number | null
  is_forecast: boolean
}

export interface ForecastSeries {
  state: string
  cancer_site: string
  gender: string
  best_model: string
  mae: number
  cluster_id: number | null
  data_points: ForecastPoint[]
}

export interface ForecastFilters {
  states: string[]
  cancer_sites: string[]
  genders: string[]
}

export async function fetchForecastFilters(): Promise<ForecastFilters> {
  const res = await fetch('/forecasting/filters')
  if (!res.ok) throw new Error(`Failed to fetch forecast filters: ${res.status}`)
  return res.json() as Promise<ForecastFilters>
}

export async function fetchForecastSeries(
  state: string,
  cancerSite: string,
  gender: string,
): Promise<ForecastSeries> {
  const params = new URLSearchParams({ state, cancer_site: cancerSite, gender })
  const res = await fetch(`/forecasting/series?${params}`)
  if (!res.ok) throw new Error(`No forecast found for these parameters: ${res.status}`)
  return res.json() as Promise<ForecastSeries>
}

export async function fetchForecastCompare(
  states: string[],
  cancerSite: string,
  gender: string,
): Promise<ForecastSeries[]> {
  const params = new URLSearchParams({
    states: states.join(','),
    cancer_site: cancerSite,
    gender,
  })
  const res = await fetch(`/forecasting/compare?${params}`)
  if (!res.ok) throw new Error(`Forecast compare failed: ${res.status}`)
  return res.json() as Promise<ForecastSeries[]>
}
