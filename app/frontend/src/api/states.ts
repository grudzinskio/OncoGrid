export interface StatesResponse {
  states: string[]
}

export async function fetchStates(): Promise<StatesResponse> {
  const res = await fetch('/api/states')
  if (!res.ok) throw new Error(`Failed to fetch states: ${res.status}`)
  return res.json() as Promise<StatesResponse>
}
