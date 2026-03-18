const API_BASE = "http://localhost:8000";

export async function fetchForecastFilters() {
  const res = await fetch(`${API_BASE}/forecasting/filters`);
  if (!res.ok) throw new Error(`Failed to fetch forecast filters: ${res.status}`);
  return res.json();
}

export async function fetchForecastSeries(state, cancerSite, gender) {
  const params = new URLSearchParams({ state });
  if (cancerSite) params.set("cancer_site", cancerSite);
  if (gender) params.set("gender", gender);
  const res = await fetch(`${API_BASE}/forecasting/series?${params}`);
  if (!res.ok) throw new Error(`Failed to fetch forecast series: ${res.status}`);
  return res.json();
}
