import { useCallback, useEffect, useRef, useState } from 'react'
import Card from './shared/Card'
import Button from './shared/Button'
import { postAgentChat, type AgentUiContext, type ChatMessage } from '../api/agent'
import { cn } from '../utils/cn'
import { ACCENT } from '../theme'

export default function AgentChat({
  theme,
  context,
  compact = false,
}: {
  theme: 'dark' | 'light'
  context?: AgentUiContext
  compact?: boolean
}) {
  const isDark = theme === 'dark'
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading, error])

  const send = useCallback(async () => {
    const text = input.trim()
    if (!text || loading) return
    setError(null)
    setInput('')
    const userMsg: ChatMessage = { role: 'user', content: text }
    const thread = [...messages, userMsg]
    setMessages(thread)
    setLoading(true)
    try {
      const res = await postAgentChat({ messages: thread, context })
      setMessages(prev => [...prev, { role: 'assistant', content: res.content }])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed')
      setInput(text)
    } finally {
      setLoading(false)
    }
  }, [context, input, loading, messages])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send()
    }
  }

  const chips = [
    context?.selected_state ? `State: ${context.selected_state}` : null,
    context?.selected_cancer_site ? `Site: ${context.selected_cancer_site}` : null,
    context?.map_metric ? `Map: ${context.map_metric}` : null,
    context?.allocation_summary?.sites ? `${context.allocation_summary.sites} allocations` : null,
  ].filter((chip): chip is string => Boolean(chip))

  return (
    <div
      className={cn(
        compact ? 'h-full p-3 flex flex-col gap-3' : 'max-w-3xl mx-auto p-4 md:p-8 min-h-full flex flex-col gap-4',
        isDark ? 'text-slate-100' : 'text-slate-900',
      )}
    >
      <header>
        <h1 className={cn('font-semibold tracking-tight', compact ? 'text-base' : 'text-lg')} style={{ color: isDark ? '#e2e8f0' : undefined }}>
          OncoGrid AI
        </h1>
        {!compact && (
          <p
            className={cn(
              'text-sm mt-1 leading-relaxed',
              isDark ? 'text-slate-400' : 'text-slate-600',
            )}
          >
            Ask in natural language about resource planning, cohort risk, and CDC-style screening policy context.
            Answers combine the Intelligence View with policy retrieval. This is for operational planning only.
          </p>
        )}
        {chips.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chips.map(chip => (
              <span
                key={chip}
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[10px] font-medium',
                  isDark ? 'border-sky-800/60 bg-sky-950/50 text-sky-200' : 'border-sky-200 bg-sky-50 text-sky-800',
                )}
              >
                {chip}
              </span>
            ))}
          </div>
        )}
      </header>

      {error && (
        <div
          role="alert"
          className={cn(
            'rounded-lg border px-3 py-2 text-sm',
            isDark ? 'border-red-900/60 bg-red-950/40 text-red-200' : 'border-red-200 bg-red-50 text-red-900',
          )}
        >
          {error}
        </div>
      )}

      <Card
        theme={theme}
        className={cn('flex-1 flex flex-col overflow-hidden', compact ? 'min-h-0' : 'min-h-[320px]', isDark ? 'border-slate-700/50' : '')}
      >
        <div
          className={cn(
            'flex-1 overflow-y-auto px-3 py-3 space-y-4',
            isDark ? 'bg-slate-900/30' : 'bg-slate-50/50',
          )}
        >
          {messages.length === 0 && !loading && (
            <p className={cn('text-sm', isDark ? 'text-slate-500' : 'text-slate-500')}>
              {context?.selected_state
                ? `Ask about ${context.selected_state}'s resource plan, cohort risk, or outreach guidance.`
                : 'Click a state or ask about resource planning, cohort risk, and screening outreach.'}
            </p>
          )}
          {messages.map((m, i) => (
            <div
              key={`${i}-${m.role}`}
              className={cn(
                'text-sm leading-relaxed rounded-xl px-3 py-2.5',
                m.role === 'user'
                  ? (isDark ? 'bg-slate-800/80 ml-8' : 'bg-sky-50 border border-sky-100 ml-8')
                  : (isDark ? 'bg-slate-900/50 mr-8' : 'bg-white border border-slate-200 mr-8'),
              )}
            >
              <span
                className="text-[10px] font-semibold uppercase tracking-wider block mb-1 opacity-70"
                style={{ color: m.role === 'user' ? ACCENT : undefined }}
              >
                {m.role === 'user' ? 'You' : 'OncoGrid'}
              </span>
              <div className="whitespace-pre-wrap">{m.content}</div>
            </div>
          ))}
          {loading && (
            <p className={cn('text-sm animate-pulse', isDark ? 'text-slate-500' : 'text-slate-500')}>
              Working (tools + model may take a minute)...
            </p>
          )}
          <div ref={bottomRef} />
        </div>

        <div className={cn('border-t p-3', isDark ? 'border-slate-700/80' : 'border-slate-200')}>
          <div className="flex gap-2">
            <textarea
              className={cn(
                'flex-1 min-h-[44px] max-h-32 rounded-lg border text-sm px-3 py-2 resize-y',
                isDark
                  ? 'bg-slate-900/80 border-slate-600 text-slate-100 placeholder:text-slate-500'
                  : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400',
              )}
              placeholder="Ask a planning question..."
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={onKey}
              rows={compact ? 1 : 2}
              disabled={loading}
              aria-label="Message"
            />
            <Button
              type="button"
              theme={theme}
              variant="primary"
              className="self-end shrink-0"
              onClick={() => void send()}
              disabled={loading || !input.trim()}
            >
              Send
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}

