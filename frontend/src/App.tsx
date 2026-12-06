import { useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, ReactNode, RefObject } from 'react'
import { ChatApiError, sendChatMessage } from './lib/chat-api'

type Message = { id: number; role: 'user' | 'assistant'; content: string; sources?: string[] }

const SESSION_STORAGE_KEY = 'shopassist-session-id'

function readSessionId(): string | null {
  try { return sessionStorage.getItem(SESSION_STORAGE_KEY) } catch { return null }
}

const suggestions = [
  { eyebrow: 'A considered upgrade', text: 'Help me choose a laptop for work and travel' },
  { eyebrow: 'Compare with confidence', text: 'What should I look for in noise-cancelling headphones?' },
  { eyebrow: 'The practical details', text: 'How do returns and refunds work?' },
]

function renderInline(text: string, keyPrefix: string) {
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`)/g
  const parts = text.split(pattern).filter(Boolean)
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`
    if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__'))) {
      return <strong key={key}>{part.slice(2, -2)}</strong>
    }
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
      return <em key={key}>{part.slice(1, -1)}</em>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={key}>{part.slice(1, -1)}</code>
    }
    return part
  })
}

function splitTableRow(line: string) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
}

function isTableDivider(line: string) {
  const cells = splitTableRow(line)
  return line.includes('|') && cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell))
}

function AssistantContent({ content }: { content: string }) {
  const lines = content.replace(/\r\n?/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index].trim()
    if (!line) { index += 1; continue }

    if (index + 1 < lines.length && line.includes('|') && isTableDivider(lines[index + 1])) {
      const headers = splitTableRow(line)
      index += 2
      const rows: string[][] = []
      while (index < lines.length && lines[index].trim().includes('|')) {
        rows.push(splitTableRow(lines[index]))
        index += 1
      }
      blocks.push(
        <div className="message-table-wrap" key={`table-${blocks.length}`} role="region" aria-label="Response table" tabIndex={0}>
          <table className="message-table">
            <thead><tr>{headers.map((cell, cellIndex) => <th key={cellIndex}>{renderInline(cell, `th-${blocks.length}-${cellIndex}`)}</th>)}</tr></thead>
            <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{headers.map((_, cellIndex) => <td key={cellIndex}>{renderInline(row[cellIndex] ?? '', `td-${blocks.length}-${rowIndex}-${cellIndex}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
      continue
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/)
    if (heading) {
      const level = Math.min(heading[1].length, 4) + 1
      const HeadingTag = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5'
      blocks.push(<HeadingTag key={`heading-${blocks.length}`}>{renderInline(heading[2], `heading-${blocks.length}`)}</HeadingTag>)
      index += 1
      continue
    }

    if (/^[-*+]\s+/.test(line)) {
      const items: string[] = []
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        items.push(lines[index].trim().replace(/^[-*+]\s+/, ''))
        index += 1
      }
      blocks.push(<ul key={`list-${blocks.length}`}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item, `list-${blocks.length}-${itemIndex}`)}</li>)}</ul>)
      continue
    }

    if (/^\d+[.)]\s+/.test(line)) {
      const items: string[] = []
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
        items.push(lines[index].trim().replace(/^\d+[.)]\s+/, ''))
        index += 1
      }
      blocks.push(<ol key={`list-${blocks.length}`}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item, `list-${blocks.length}-${itemIndex}`)}</li>)}</ol>)
      continue
    }

    const paragraph = [line]
    index += 1
    while (index < lines.length && lines[index].trim() && !/^\s*(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/.test(lines[index]) && !(lines[index].includes('|') && index + 1 < lines.length && isTableDivider(lines[index + 1]))) {
      paragraph.push(lines[index].trim())
      index += 1
    }
    blocks.push(<p key={`paragraph-${blocks.length}`}>{renderInline(paragraph.join(' '), `paragraph-${blocks.length}`)}</p>)
  }

  return <div className="message-content">{blocks}</div>
}

function Mark() {
  return <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 30 30"><path d="M5 22.5 12.5 7l5 10 3-6 4.5 11.5"/><path d="M5 22.5h20"/></svg></span>
}

function ArrowIcon() {
  return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11M10 5l5 5-5 5" /></svg>
}

function App() {
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [sessionId, setSessionId] = useState<string | null>(readSessionId)
  const [failedMessage, setFailedMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [sourcesOpen, setSourcesOpen] = useState<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const activeRequest = useRef<AbortController | null>(null)
  const nextMessageId = useRef(0)
  const hasConversation = messages.length > 0

  function resetConversation() {
    activeRequest.current?.abort()
    activeRequest.current = null
    try { sessionStorage.removeItem(SESSION_STORAGE_KEY) } catch { /* Storage may be disabled by the browser. */ }
    setSessionId(null)
    setMessages([])
    setDraft('')
    setFailedMessage('')
    setErrorMessage('')
    setLoading(false)
    setSourcesOpen(null)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  async function submitMessage(content: string, addUserMessage = true) {
    if (!content || activeRequest.current) return
    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setFailedMessage('')
    setErrorMessage('')
    if (addUserMessage) setMessages((current) => [...current, { id: ++nextMessageId.current, role: 'user', content }])
    setDraft('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'

    try {
      const reply = await sendChatMessage(content, sessionId, controller.signal)
      if (activeRequest.current !== controller) return
      setSessionId(reply.session_id)
      try { sessionStorage.setItem(SESSION_STORAGE_KEY, reply.session_id) } catch { /* Keep the session in memory for this page. */ }
      setMessages((current) => [...current, {
        id: ++nextMessageId.current, role: 'assistant', content: reply.response,
        ...(reply.sources ? { sources: reply.sources } : {}),
      }])
    } catch (error) {
      if (activeRequest.current !== controller || (error instanceof DOMException && error.name === 'AbortError')) return
      setFailedMessage(content)
      setErrorMessage(error instanceof ChatApiError ? error.message : 'Something went wrong. Please try again.')
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null
        setLoading(false)
      }
    }
  }

  function sendMessage(event?: FormEvent) {
    event?.preventDefault()
    if (loading || failedMessage) return
    const content = draft.trim()
    if (content) void submitMessage(content)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      sendMessage()
    }
  }

  function choosePrompt(text: string) {
    setDraft(text)
    requestAnimationFrame(() => {
      textareaRef.current?.focus()
      if (textareaRef.current) textareaRef.current.style.height = 'auto'
    })
  }

  function retryMessage() {
    if (failedMessage) void submitMessage(failedMessage, false)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home" onClick={(event) => { event.preventDefault(); resetConversation() }} aria-label="ShopAssist home">
          <Mark /><span>shopassist</span>
        </a>
        <div className="topbar-right">
          <span className="topbar-note"><span className="status-dot" /> A more considered way to shop</span>
          <button className="new-chat" onClick={resetConversation} type="button"><span className="plus" aria-hidden="true">+</span> New conversation</button>
        </div>
      </header>

      <main className="workspace">
        {!hasConversation ? (
          <section className="welcome" aria-labelledby="welcome-title">
            <div className="welcome-copy">
              <div className="eyebrow"><span className="eyebrow-line" /> YOUR SHOPPING, IN GOOD COMPANY</div>
              <h1 id="welcome-title">Find the right thing.<br /><em>Feel good about it.</em></h1>
              <p className="intro">A thoughtful shopping companion to help you explore options, compare what matters, and make a choice that feels right for you.</p>
              <div className="composer-wrap welcome-composer">
<Composer value={draft} setValue={setDraft} onSend={sendMessage} onKeyDown={handleKeyDown} textareaRef={textareaRef} disabled={loading || Boolean(failedMessage)} />
                <div className="composer-foot"><span>Ask naturally. There’s no wrong place to start.</span><span>↵ <span className="muted">to send</span></span></div>
              </div>
              <div className="suggestion-area">
                <div className="suggestion-heading">A few ways to begin <span>01 — 03</span></div>
                <div className="suggestion-list">
                  {suggestions.map((item, index) => (
                    <button className="suggestion" key={item.eyebrow} onClick={() => choosePrompt(item.text)} type="button">
                      <span className="suggestion-index">0{index + 1}</span>
                      <span className="suggestion-content"><span className="suggestion-eyebrow">{item.eyebrow}</span><span className="suggestion-text">{item.text}</span></span>
                      <span className="suggestion-arrow"><ArrowIcon /></span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <aside className="editorial-panel" aria-label="How ShopAssist helps you shop">
              <div className="panel-topline"><span>THE SHOPPING EDIT</span><span>VOL. 01</span></div>
              <div className="orbit-art" aria-hidden="true">
                <div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" />
                <div className="orbit-center"><Mark /></div>
                <span className="orbit-label label-explore">Explore</span><span className="orbit-label label-compare">Compare</span><span className="orbit-label label-decide">Decide</span>
                <span className="orbit-dot dot-one" /><span className="orbit-dot dot-two" /><span className="orbit-dot dot-three" />
              </div>
              <div className="panel-caption"><span className="caption-number">01 / 03</span><p>Less scrolling.<br /><strong>More certainty.</strong></p></div>
              <div className="panel-bottom"><span>GOOD CHOICES START WITH<br />THE RIGHT QUESTIONS.</span><span className="panel-spark" aria-hidden="true">✳</span></div>
            </aside>
            <div className="welcome-footer"><span>Made for the things you actually need.</span><span>PRODUCTS · POLICIES · PERSPECTIVE</span></div>
          </section>
        ) : (
          <section className="conversation" aria-label="Conversation">
            <div className="conversation-heading"><div><span className="eyebrow"><span className="eyebrow-line" /> YOUR CONVERSATION</span><h1>Let’s find your <em>right fit.</em></h1></div><span className="conversation-meta">A little more clarity, one question at a time.</span></div>
            <div className="message-list" aria-live="polite">
              {messages.map((message) => (
                <article className={`message message-${message.role}`} key={message.id}>
                  <div className="message-label">{message.role === 'user' ? 'YOU' : 'SHOPASSIST'}</div>
                  <div className="message-body">{message.role === 'assistant' ? <AssistantContent content={message.content} /> : message.content}</div>
                  {message.sources && message.sources.length > 0 && <div className="sources"><button onClick={() => setSourcesOpen(sourcesOpen === message.id ? null : message.id)} type="button" aria-expanded={sourcesOpen === message.id}>Sources <span>{sourcesOpen === message.id ? '−' : '+'}</span></button>{sourcesOpen === message.id && <ul>{message.sources.map((source) => <li key={source}>{source}</li>)}</ul>}</div>}
                </article>
              ))}
              {loading && <div className="loading-message" role="status"><span className="loading-dots" aria-hidden="true"><i /><i /><i /></span><span>ShopAssist is thinking…</span></div>}
              {failedMessage && <div className="connection-note" role="alert"><span className="note-icon">!</span><div><strong>This message wasn’t delivered.</strong><p>{errorMessage} Your message is preserved so you can retry.</p></div><button type="button" onClick={retryMessage}>Retry message <ArrowIcon /></button></div>}
            </div>
            <div className="conversation-bottom">
              {!failedMessage && !loading && <div className="followup-prompts">{suggestions.slice(0, 2).map((item) => <button key={item.eyebrow} type="button" onClick={() => choosePrompt(item.text)}>{item.text}<span>＋</span></button>)}</div>}
              <div className="composer-wrap"><Composer value={draft} setValue={setDraft} onSend={sendMessage} onKeyDown={handleKeyDown} textareaRef={textareaRef} disabled={loading || Boolean(failedMessage)} /><div className="composer-foot"><span>ShopAssist is a shopping companion, not a storefront.</span><span>↵ <span className="muted">to send</span></span></div></div>
            </div>
          </section>
        )}
      </main>
      <footer className="site-footer"><span>© SHOPASSIST</span><span>THOUGHTFUL SHOPPING, MADE SIMPLE</span><span>BUILT FOR BETTER CHOICES <span className="footer-mark">✳</span></span></footer>
    </div>
  )
}

type ComposerProps = {
  value: string
  setValue: (value: string) => void
  onSend: (event?: FormEvent) => void
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  textareaRef: RefObject<HTMLTextAreaElement | null>
  disabled?: boolean
}

function Composer({ value, setValue, onSend, onKeyDown, textareaRef, disabled = false }: ComposerProps) {
  return (
    <form className="composer" onSubmit={onSend}>
      <label className="sr-only" htmlFor="message-input">What are you shopping for?</label>
      <textarea id="message-input" ref={textareaRef} rows={1} value={value} onChange={(event) => { setValue(event.target.value); event.target.style.height = 'auto'; event.target.style.height = `${Math.min(event.target.scrollHeight, 160)}px` }} onKeyDown={onKeyDown} placeholder="Tell us what you’re looking for…" disabled={disabled} />
      <button type="submit" className="send-button" aria-label="Send message" disabled={disabled || !value.trim()}><ArrowIcon /></button>
    </form>
  )
}

export default App
