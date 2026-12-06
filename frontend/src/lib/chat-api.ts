export type ChatReply = {
  response: string
  session_id: string
  sources?: string[]
}

export type BackendHealth = { status: string; message: string }

export class ChatApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ChatApiError'
    this.status = status
  }
}

const CHAT_PATH = '/chat'
const HEALTH_PATH = '/'
const REQUEST_TIMEOUT_MS = 60_000

function parseObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') throw new ChatApiError('The chat service returned an invalid response.')
  return value as Record<string, unknown>
}

function parseReply(value: unknown): ChatReply {
  const body = parseObject(value)
  if (typeof body.response !== 'string' || !body.response.trim()) {
    throw new ChatApiError('The chat service returned an empty or invalid reply.')
  }
  if (typeof body.session_id !== 'string' || !body.session_id.trim()) {
    throw new ChatApiError('The chat service returned an invalid session.')
  }
  if (body.sources !== undefined && (!Array.isArray(body.sources) || !body.sources.every((source) => typeof source === 'string'))) {
    throw new ChatApiError('The chat service returned invalid source labels.')
  }

  return {
    response: body.response,
    session_id: body.session_id,
    ...(body.sources === undefined ? {} : { sources: body.sources as string[] }),
  }
}

function statusMessage(status: number): string {
  if (status === 500) return 'The server could not process that message. Please try again.'
  if (status === 502) return 'A shopping service is temporarily unavailable. Please try again shortly.'
  return `The chat service returned an error (${status}). Please try again.`
}

async function fetchJson(path: string, init: RequestInit, signal?: AbortSignal): Promise<unknown> {
  const timeoutController = new AbortController()
  let timedOut = false
  const timeout = window.setTimeout(() => {
    timedOut = true
    timeoutController.abort()
  }, REQUEST_TIMEOUT_MS)

  try {
    const requestSignal = signal ? AbortSignal.any([signal, timeoutController.signal]) : timeoutController.signal
    const response = await fetch(path, { ...init, signal: requestSignal })
    if (!response.ok) throw new ChatApiError(statusMessage(response.status), response.status)
    try {
      return await response.json()
    } catch {
      throw new ChatApiError('The chat service returned malformed data. Please try again.')
    }
  } catch (error) {
    if (error instanceof ChatApiError) throw error
    if (timedOut) throw new ChatApiError('The request took too long. Your message is available to retry.')
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ChatApiError('Could not reach ShopAssist. Check that the backend is running and try again.')
  } finally {
    window.clearTimeout(timeout)
  }
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  const value = parseObject(await fetchJson(HEALTH_PATH, { headers: { Accept: 'application/json' } }))
  if (typeof value.status !== 'string' || typeof value.message !== 'string') {
    throw new ChatApiError('The backend health endpoint returned an invalid response.')
  }
  return { status: value.status, message: value.message }
}

export async function sendChatMessage(message: string, sessionId: string | null, signal?: AbortSignal): Promise<ChatReply> {
  const value = await fetchJson(CHAT_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(sessionId ? { message, session_id: sessionId } : { message }),
  }, signal)
  return parseReply(value)
}
