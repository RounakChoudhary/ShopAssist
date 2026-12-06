import { useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent, RefObject } from 'react'

type Message = { id: number; role: 'user' | 'assistant'; content: string; sources?: string[] }

const suggestions = [
  { eyebrow: 'A considered upgrade', text: 'Help me choose a laptop for work and travel' },
  { eyebrow: 'Compare with confidence', text: 'What should I look for in noise-cancelling headphones?' },
  { eyebrow: 'The practical details', text: 'How do returns and refunds work?' },
]

function Mark() {
  return <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 30 30"><path d="M5 22.5 12.5 7l5 10 3-6 4.5 11.5"/><path d="M5 22.5h20"/></svg></span>
}

function ArrowIcon() {
  return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11M10 5l5 5-5 5" /></svg>
}

function App() {
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [failedMessage, setFailedMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [sourcesOpen, setSourcesOpen] = useState<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const hasConversation = messages.length > 0

  function resetConversation() {
    setMessages([])
    setDraft('')
    setFailedMessage('')
    setNotice('')
    setSourcesOpen(null)
    requestAnimationFrame(() => textareaRef.current?.focus())
  }

  function sendMessage(event?: FormEvent) {
    event?.preventDefault()
    const content = draft.trim()
    if (!content || failedMessage) return
    setMessages((current) => [...current, { id: Date.now(), role: 'user', content }])
    setFailedMessage(content)
    setNotice('')
    setDraft('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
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
    setDraft(failedMessage)
    setFailedMessage('')
    setNotice('Your message is back in the composer. It has not been sent.')
    requestAnimationFrame(() => textareaRef.current?.focus())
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

      <main className={`workspace ${hasConversation ? 'in-conversation' : ''}`}>
        {!hasConversation ? (
          <section className="welcome" aria-labelledby="welcome-title">
            <div className="welcome-copy">
              <div className="eyebrow"><span className="eyebrow-line" /> YOUR SHOPPING, IN GOOD COMPANY</div>
              <h1 id="welcome-title">Find the right thing.<br /><em>Feel good about it.</em></h1>
              <p className="intro">A thoughtful shopping companion to help you explore options, compare what matters, and make a choice that feels right for you.</p>
              <div className="composer-wrap welcome-composer">
<Composer value={draft} setValue={setDraft} onSend={sendMessage} onKeyDown={handleKeyDown} textareaRef={textareaRef} disabled={Boolean(failedMessage)} />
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
                  <div className="message-body">{message.content}</div>
                  {message.sources && message.sources.length > 0 && <div className="sources"><button onClick={() => setSourcesOpen(sourcesOpen === message.id ? null : message.id)} type="button" aria-expanded={sourcesOpen === message.id}>Sources <span>{sourcesOpen === message.id ? '−' : '+'}</span></button>{sourcesOpen === message.id && <ul>{message.sources.map((source) => <li key={source}>{source}</li>)}</ul>}</div>}
                </article>
              ))}
              {failedMessage && <div className="connection-note" role="status"><span className="note-icon">!</span><div><strong>This message hasn’t been sent.</strong><p>The chat service is not connected yet. Your text is safe here; API integration is the next step.</p></div><button type="button" onClick={retryMessage}>Return to composer <ArrowIcon /></button></div>}
              {notice && <p className="inline-notice" role="status">{notice}</p>}
            </div>
            <div className="conversation-bottom">
              {!failedMessage && <div className="followup-prompts">{suggestions.slice(0, 2).map((item) => <button key={item.eyebrow} type="button" onClick={() => choosePrompt(item.text)}>{item.text}<span>＋</span></button>)}</div>}
              <div className="composer-wrap"><Composer value={draft} setValue={setDraft} onSend={sendMessage} onKeyDown={handleKeyDown} textareaRef={textareaRef} disabled={Boolean(failedMessage)} /><div className="composer-foot"><span>ShopAssist is a shopping companion, not a storefront.</span><span>↵ <span className="muted">to send</span></span></div></div>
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
