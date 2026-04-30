export type ChatRole = 'user' | 'assistant' | 'system'

export interface ChatMessage {
  role: ChatRole
  content: string
}

export interface AgentChatResponse {
  content: string
  served_model_name?: string | null
}

export interface AgentUiContext {
  selected_state?: string | null
  selected_cancer_site?: string | null
  map_metric?: string | null
  state_summary?: {
    total_projected_patients?: number | null
    total_machines_needed?: number | null
    high_priority_count?: number | null
    top_cancer_sites?: string[]
  } | null
  allocation_summary?: {
    sites?: number
    states?: number
    facilities?: number
    total_machines?: number
  } | null
}

export async function postAgentChat(payload: ({ messages: ChatMessage[] } | { message: string }) & { context?: AgentUiContext; test_mode?: boolean }): Promise<AgentChatResponse> {
  const res = await fetch('/api/agent/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const detail = await res.text()
    let msg = detail
    try {
      const j = JSON.parse(detail) as { detail?: string | { msg?: string } }
      if (typeof j.detail === 'string') msg = j.detail
    } catch {
      /* use raw */
    }
    throw new Error(msg || `Agent request failed (${res.status})`)
  }
  return res.json() as Promise<AgentChatResponse>
}
