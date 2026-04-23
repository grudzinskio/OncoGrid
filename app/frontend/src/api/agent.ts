export type ChatRole = 'user' | 'assistant' | 'system'

export interface ChatMessage {
  role: ChatRole
  content: string
}

export interface AgentChatResponse {
  content: string
  served_model_name?: string | null
}

export async function postAgentChat(payload: { messages: ChatMessage[] } | { message: string }): Promise<AgentChatResponse> {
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
