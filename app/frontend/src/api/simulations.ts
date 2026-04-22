const BASE = 'http://localhost:8003'

export interface AllocationRequest {
  w_vol: number
  w_disp: number
  w_dist: number
  n_sites: number
  total_machines: number
  cancer_site?: string | null
}

export interface AllocatedSite {
  state: string
  city?: string | null
  longitude: number
  latitude: number
  h3_index: string
  score: number
  z_vol: number
  z_disp: number
  z_dist: number
  z_vol_raw: number | null
  z_disp_raw: number | null
  nearest_facility_dist_km: number | null
  machines_allocated: number
}

export interface FacilityLocation {
  facility_name: string
  state: string
  longitude: number
  latitude: number
}

export interface AllocationResponse {
  sites: AllocatedSite[]
  facilities: FacilityLocation[]
  weights: { w_vol: number; w_disp: number; w_dist: number }
  total_machines: number
  n_requested: number
}

export async function postAllocate(req: AllocationRequest): Promise<AllocationResponse> {
  const res = await fetch(`${BASE}/simulations/allocate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  })
  if (!res.ok) {
    const detail = await res.text()
    throw new Error(`Simulation failed (${res.status}): ${detail}`)
  }
  return res.json()
}

export async function fetchFacilities(): Promise<FacilityLocation[]> {
  const res = await fetch(`${BASE}/simulations/facilities`)
  if (!res.ok) throw new Error(`Failed to fetch facilities (${res.status})`)
  return res.json()
}
