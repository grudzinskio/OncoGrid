import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import Card from './shared/Card'
import Button from './shared/Button'
import { postAgentChat, type AgentUiContext, type ChatMessage } from '../api/agent'
import { cn } from '../utils/cn'
import { ACCENT } from '../theme'

function formatInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="rounded bg-slate-500/10 px-1 py-0.5 font-mono text-[0.9em]">{part.slice(1, -1)}</code>
    }
    return <span key={i}>{part}</span>
  })
}

function AgentMessageContent({ content, isDark }: { content: string; isDark: boolean }) {
  const blocks = useMemo(() => {
    const lines = content.split('\n')
    const out: React.ReactNode[] = []
    let i = 0

    while (i < lines.length) {
      const line = lines[i].trim()
      if (!line) { i += 1; continue }

      if (line.startsWith('## ')) {
        out.push(
          <h3 key={i} className={cn('mt-3 first:mt-0 text-sm font-semibold', isDark ? 'text-sky-100' : 'text-sky-900')}>
            {formatInline(line.slice(3))}
          </h3>,
        )
        i += 1
        continue
      }

      if (line.startsWith('|') && lines[i + 1]?.trim().startsWith('|---')) {
        const tableLines: string[] = [line]
        i += 2
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i].trim())
          i += 1
        }
        const rows = tableLines.map(row => row.split('|').slice(1, -1).map(cell => cell.trim()))
        const [head, ...body] = rows
        out.push(
          <div key={`table-${i}`} className="my-3 overflow-x-auto rounded-lg border border-slate-500/20">
            <table className="w-full min-w-[26rem] border-collapse text-xs">
              <thead className={isDark ? 'bg-slate-800/80 text-slate-200' : 'bg-slate-100 text-slate-700'}>
                <tr>{head.map((cell, idx) => <th key={idx} className="px-3 py-2 text-left font-semibold">{formatInline(cell)}</th>)}</tr>
              </thead>
              <tbody>
                {body.map((row, r) => (
                  <tr key={r} className={cn('border-t', isDark ? 'border-slate-700/70' : 'border-slate-200')}>
                    {row.map((cell, c) => <td key={c} className="px-3 py-2 align-top">{formatInline(cell)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        )
        continue
      }

      if (/^\d+\.\s+/.test(line) || line.startsWith('- ')) {
        const ordered = /^\d+\.\s+/.test(line)
        const items: string[] = []
        while (i < lines.length) {
          const itemLine = lines[i].trim()
          if (ordered && /^\d+\.\s+/.test(itemLine)) {
            items.push(itemLine.replace(/^\d+\.\s+/, ''))
            i += 1
            continue
          }
          if (!ordered && itemLine.startsWith('- ')) {
            items.push(itemLine.slice(2))
            i += 1
            continue
          }
          break
        }
        const ListTag = ordered ? 'ol' : 'ul'
        out.push(
          <ListTag key={`list-${i}`} className={cn('my-2 space-y-1 pl-5 text-sm', ordered ? 'list-decimal' : 'list-disc')}>
            {items.map((item, idx) => <li key={idx}>{formatInline(item)}</li>)}
          </ListTag>,
        )
        continue
      }

      out.push(<p key={i} className="my-2 text-sm leading-relaxed">{formatInline(line)}</p>)
      i += 1
    }

    return out
  }, [content, isDark])

  return <div className="space-y-1">{blocks}</div>
}

export default function AgentChat({
  theme,
  context,
  compact = false,
  testMode = false,
  draftPrompt,
}: {
  theme: 'dark' | 'light'
  context?: AgentUiContext
  compact?: boolean
  testMode?: boolean
  draftPrompt?: string | null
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

  useEffect(() => {
    if (draftPrompt) setInput(draftPrompt)
  }, [draftPrompt])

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
      const res = await postAgentChat({ messages: thread, context, test_mode: testMode })
      setMessages(prev => [...prev, { role: 'assistant', content: res.content }])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed')
      setInput(text)
    } finally {
      setLoading(false)
    }
  }, [context, input, loading, messages, testMode])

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
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className={cn('font-semibold tracking-tight', compact ? 'text-base' : 'text-lg')} style={{ color: isDark ? '#e2e8f0' : undefined }}>
              OncoGrid AI
            </h1>
            <p className={cn('mt-0.5 text-xs', isDark ? 'text-slate-500' : 'text-slate-500')}>
              Evidence-backed planning assistant
            </p>
          </div>
        </div>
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
        className={cn(
          'flex-1 flex flex-col overflow-hidden',
          compact ? 'min-h-0' : 'min-h-[320px]',
          isDark ? 'border-slate-700/80 bg-slate-950' : 'bg-white',
        )}
      >
        <div
          className={cn(
            'agent-scroll flex-1 overflow-y-auto px-3 py-3 space-y-4',
            isDark ? 'bg-slate-950' : 'bg-slate-50',
          )}
        >
          {messages.length === 0 && !loading && (
            <div className={cn('rounded-lg border p-3 text-sm', isDark ? 'border-slate-800 bg-slate-950/40 text-slate-400' : 'border-slate-200 bg-white text-slate-600')}>
              <p>
                {context?.selected_state
                  ? `Ask about ${context.selected_state}'s resource plan, cohort risk, or outreach guidance.`
                  : 'Ask about resource planning, cohort risk, and screening outreach.'}
              </p>
            </div>
          )}
          {messages.map((m, i) => (
            <div
              key={`${i}-${m.role}`}
              className={cn(
                'text-sm leading-relaxed rounded-xl px-3 py-2.5',
                m.role === 'user'
                  ? (isDark ? 'bg-slate-800 ml-8 ring-1 ring-slate-700/70' : 'bg-sky-50 border border-sky-100 ml-8')
                  : (isDark ? 'bg-slate-900 mr-8 ring-1 ring-slate-700/80' : 'bg-white border border-slate-200 mr-8'),
              )}
            >
              <span
                className="text-[10px] font-semibold uppercase tracking-wider block mb-1 opacity-70"
                style={{ color: m.role === 'user' ? ACCENT : undefined }}
              >
                {m.role === 'user' ? 'You' : 'OncoGrid'}
              </span>
              {m.role === 'assistant' ? (
                <AgentMessageContent content={m.content} isDark={isDark} />
              ) : (
                <div className="whitespace-pre-wrap">{m.content}</div>
              )}
            </div>
          ))}
          {loading && (
            <div className={cn('rounded-lg border px-3 py-2 text-sm animate-pulse', isDark ? 'border-slate-800 bg-slate-950/40 text-slate-400' : 'border-slate-200 bg-white text-slate-500')}>
              {testMode ? 'Rendering deterministic demo response...' : 'Working through tools and model serving...'}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className={cn('border-t p-3', isDark ? 'border-slate-700/80' : 'border-slate-200')}>
          <div className="flex gap-2">
            <textarea
              className={cn(
                'flex-1 min-h-[44px] max-h-32 rounded-lg border text-sm px-3 py-2 resize-y',
                isDark
                  ? 'bg-slate-950 border-slate-600 text-slate-100 placeholder:text-slate-500'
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
              <Send className="h-3.5 w-3.5" />
              Send
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
