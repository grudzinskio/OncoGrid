const API_BASE = "http://localhost:8000";

export async function fetchOverview() {
  const res = await fetch(`${API_BASE}/clusters/overview`);
  if (!res.ok) throw new Error(`Failed to fetch overview: ${res.status}`);
  return res.json();
}

export async function fetchAssignments() {
  const res = await fetch(`${API_BASE}/clusters/assignments`);
  if (!res.ok) throw new Error(`Failed to fetch assignments: ${res.status}`);
  return res.json();
}
