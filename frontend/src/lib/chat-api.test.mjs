import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { sendChatMessage, ChatApiError, checkBackendHealth } from './chat-api.ts'

const originalFetch = globalThis.fetch
const originalWindow = globalThis.window

beforeEach(() => { globalThis.window = { setTimeout, clearTimeout } })

afterEach(() => {
  globalThis.fetch = originalFetch
  globalThis.window = originalWindow
})

test('sends only the message on a new session and echoes the server session on follow-up', async () => {
  const bodies = []
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/chat')
    assert.equal(options.headers['Content-Type'], 'application/json')
    bodies.push(JSON.parse(options.body))
    return Response.json({ response: 'A grounded reply.', session_id: 'session-123' })
  }

  const first = await sendChatMessage('Hello', null)
  const second = await sendChatMessage('More details?', first.session_id)
  assert.deepEqual(bodies, [{ message: 'Hello' }, { message: 'More details?', session_id: 'session-123' }])
  assert.equal(second.response, 'A grounded reply.')
})

test('keeps optional source labels exactly as returned', async () => {
  globalThis.fetch = async () => Response.json({ response: 'Policy answer', session_id: 's', sources: ['Returns.md — Refunds'] })
  assert.deepEqual(await sendChatMessage('How do refunds work?', null), {
    response: 'Policy answer', session_id: 's', sources: ['Returns.md — Refunds'],
  })
})

test('maps backend HTTP failures to actionable errors', async (t) => {
  for (const [status, expected] of [[500, 'The server could not process'], [502, 'A shopping service']]) {
    await t.test(String(status), async () => {
      globalThis.fetch = async () => new Response('', { status })
      await assert.rejects(sendChatMessage('Question', null), (error) => {
        assert.ok(error instanceof ChatApiError)
        assert.equal(error.status, status)
        assert.ok(error.message.startsWith(expected))
        return true
      })
    })
  }
})

test('rejects malformed JSON, missing/empty response, and invalid source labels', async (t) => {
  const badBodies = [
    new Response('{', { status: 200 }),
    Response.json({ session_id: 's' }),
    Response.json({ response: '  ', session_id: 's' }),
    Response.json({ response: 'ok', session_id: 's', sources: [4] }),
  ]
  for (const [index, response] of badBodies.entries()) {
    await t.test(`invalid payload ${index + 1}`, async () => {
      globalThis.fetch = async () => response
      await assert.rejects(sendChatMessage('Question', null), ChatApiError)
    })
  }
})

test('maps network errors and request deadlines without treating them as replies', async (t) => {
  await t.test('network failure', async () => {
    globalThis.fetch = async () => { throw new TypeError('offline') }
    await assert.rejects(sendChatMessage('Question', null), /Could not reach ShopAssist/)
  })
  await t.test('timeout', async () => {
    globalThis.window = { setTimeout(callback) { callback(); return 1 }, clearTimeout() {} }
    globalThis.fetch = async (_url, { signal }) => {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      return Response.json({ response: 'late', session_id: 's' })
    }
    await assert.rejects(sendChatMessage('Question', null), /request took too long/)
  })
})

test('propagates an interrupted request without translating it into a service error', async () => {
  const controller = new AbortController()
  controller.abort()
  globalThis.fetch = async (_url, { signal }) => {
    assert.equal(signal.aborted, true)
    throw new DOMException('Aborted', 'AbortError')
  }
  await assert.rejects(sendChatMessage('Question', null, controller.signal), (error) => error.name === 'AbortError')
})

test('validates health endpoint response', async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/')
    assert.equal(options.headers.Accept, 'application/json')
    return Response.json({ status: 'online', message: 'ShopAssist Backend is running' })
  }
  assert.deepEqual(await checkBackendHealth(), { status: 'online', message: 'ShopAssist Backend is running' })
})
