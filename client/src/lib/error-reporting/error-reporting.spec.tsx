import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BoardErrorBoundary } from '@/features/squad-board/board-error-boundary'
import { SquadErrorBoundary } from '@/features/lobby/components/squad-error-boundary'
import { ApiClientError, ApiContractError } from '@/lib/api-contract'
import { startErrorReporting } from './start'
// Loaded here, so no test waits for the SDK, which is slow to load on a busy machine.
import './sentry'

const DSN = 'https://publickey@sentry.test/42'
const RELEASE = 'a'.repeat(40)
const ORIGIN = window.location.origin

/** Values that must never be found in anything the browser sends. */
const PLANTED = {
  name: 'Planted Playername',
  squadCode: 'PLANT7',
  query: 'planted-oauth-code',
  fragment: 'planted-fragment',
  cookie: 'planted-cookie-value',
  chat: 'planted chat text',
  email: 'planted@example.com',
}

interface Frame {
  filename?: string
}
interface SentEvent {
  transaction: string
  release: string
  request: { url: string }
  exception: {
    values: {
      type: string
      value: string
      mechanism: { type: string; handled: boolean }
      stacktrace?: { frames: Frame[] }
    }[]
  }
  debug_meta?: { images: { code_file: string; debug_id: string }[] }
  breadcrumbs?: unknown
  user?: unknown
}

// One function for the whole file: the SDK keeps the first `fetch` it finds.
const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()

/** Everything that left, headers and address included, as one text. */
const outgoing = () => JSON.stringify(send.mock.calls)

function sentEvents(): SentEvent[] {
  return send.mock.calls.map(([, { body }]) => {
    const lines = String(body).trim().split('\n')
    return JSON.parse(lines.at(-1) ?? '') as SentEvent
  })
}

async function waitForEvents(count: number): Promise<SentEvent[]> {
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(count))
  return sentEvents()
}

function throwUncaught(error: unknown): void {
  window.dispatchEvent(new ErrorEvent('error', { error, message: String(error) }))
}

function rejectUnhandled(reason: unknown): void {
  window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }))
}

function withStack(error: Error, ...frames: string[]): Error {
  error.stack = [
    `${error.name}: ${error.message}`,
    ...frames.map((frame) => `    at ${frame}`),
  ].join('\n')
  return error
}

function Broken({ error }: { error: Error }): never {
  throw error
}

let stop: () => void

beforeEach(() => {
  send.mockReset().mockImplementation(async () => new Response('{}'))
  vi.stubGlobal('fetch', send)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  window.history.replaceState(null, '', '/')
  stop = startErrorReporting({ dsn: DSN, release: RELEASE })
})

afterEach(() => {
  stop()
  document.cookie = 'session=; max-age=0'
  vi.restoreAllMocks()
})

describe('privacy of a report', () => {
  it('sends none of the planted values, whatever carries them', async () => {
    const user = userEvent.setup()
    document.cookie = `session=${PLANTED.cookie}`
    document.title = `${PLANTED.name} | Squadzr`

    // The harness resets the address on a render, so the button comes first.
    render(<button aria-label={PLANTED.name}>{PLANTED.chat}</button>)
    window.history.replaceState(
      null,
      '',
      `/squads/${PLANTED.squadCode}?code=${PLANTED.query}#${PLANTED.fragment}`
    )
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(window.location.href)

    // What a breadcrumb would hold: a click, a console line and a navigation.
    await user.click(screen.getByRole('button', { name: PLANTED.name }))
    console.error('Hello', PLANTED.name, PLANTED.email)
    window.history.pushState(null, '', `${window.location.href}&player=${PLANTED.name}`)

    const page = window.location.href
    expect(page).toContain(`/squads/${PLANTED.squadCode}?code=${PLANTED.query}#${PLANTED.fragment}`)
    const everything = Object.values(PLANTED).join(' ')
    throwUncaught(
      withStack(
        Object.assign(new Error(everything, { cause: new Error(PLANTED.name) }), {
          viewer: PLANTED,
        }),
        `run (${page}:1:1)`,
        `load (${ORIGIN}/_next/static/chunks/app.js?v=${PLANTED.query}:1:2)`
      )
    )
    const fakeFrames = [
      `at ${PLANTED.name} (${ORIGIN}/_next/static/chunks/a.js:1:1)`,
      `at Planted (${ORIGIN}/_next/static/chunks/a.js:1:1)`,
    ]
    throwUncaught(withStack(new Error(`a\n    ${fakeFrames.join('\n    ')}`), `run (${page}:1:1)`))
    rejectUnhandled(PLANTED)
    rejectUnhandled(PLANTED.chat)
    throwUncaught(Object.assign(new TypeError(`"${PLANTED.name}" is not a function`)))
    throwUncaught(Object.assign(new Error('x'), { name: PLANTED.name }))
    throwUncaught(new ApiClientError(`${PLANTED.name} is in the Squad`, 409, PLANTED.name))
    throwUncaught(
      new ApiContractError('GET', `/api/rooms/${PLANTED.squadCode}/messages`, 200, [
        { path: PLANTED.name, code: 'invalid_type' },
      ])
    )
    render(
      <BoardErrorBoundary fallback={null}>
        <Broken error={new Error(`Cannot render ${PLANTED.name}`)} />
      </BoardErrorBoundary>
    )

    const events = await waitForEvents(9)
    expect(outgoing()).not.toContain('"Planted"')
    for (const value of Object.values(PLANTED)) {
      expect(outgoing()).not.toContain(value)
      expect(outgoing()).not.toContain(encodeURIComponent(value))
    }
    expect(events[0]).toMatchObject({
      transaction: '/squads/:id',
      request: { url: `${ORIGIN}/squads/:id` },
    })
    for (const event of events) {
      expect(event).not.toHaveProperty('breadcrumbs')
      expect(event).not.toHaveProperty('user')
    }
  })

  it('sends only the fields named in the scrubbing, and no address, cookie or trace', async () => {
    throwUncaught(new Error('anything'))

    const [event] = await waitForEvents(1)
    expect(Object.keys(event ?? {}).sort()).toEqual([
      'environment',
      'event_id',
      'exception',
      'level',
      'platform',
      'release',
      'request',
      'sdk',
      'timestamp',
      'transaction',
    ])
    expect(event).toMatchObject({ sdk: { settings: { infer_ip: 'never' } } })
    const [url, init] = send.mock.calls[0] ?? []
    expect(url).toMatch(/^https:\/\/sentry\.test\/api\/42\/envelope\//)
    expect(init).toMatchObject({ referrerPolicy: 'strict-origin' })
    expect(init).not.toHaveProperty('credentials', 'include')
    expect(String(init?.body).split('\n')[0]).not.toContain('"trace"')
  })
})

describe('what a report says', () => {
  it('names the page, the release, the kind of error and our own scripts', async () => {
    window.history.replaceState(null, '', '/pt-br/games/valorant')
    throwUncaught(
      withStack(
        new TypeError("Cannot read properties of undefined (reading 'name')"),
        `Card (${ORIGIN}/_next/static/chunks/card.js:1:22)`,
        'beacon (https://static.cloudflareinsights.com/beacon.min.js/abc:3:1)'
      )
    )

    const [event] = await waitForEvents(1)
    expect(event).toMatchObject({
      release: RELEASE,
      transaction: '/pt-br/games/:id',
      exception: {
        values: [
          {
            type: 'TypeError',
            value: 'Cannot read properties of undefined',
            stacktrace: {
              frames: [
                { filename: 'https://static.cloudflareinsights.com', lineno: 3, colno: 1 },
                {
                  filename: `${ORIGIN}/_next/static/chunks/card.js`,
                  function: 'Card',
                  lineno: 1,
                  colno: 22,
                },
              ],
            },
          },
        ],
      },
    })
  })

  it.each([
    [new ApiClientError('Room is full', 409, 'ROOM_FULL'), 'HTTP 409 ROOM_FULL'],
    [
      new ApiContractError('GET', '/api/rooms/AB12CD', 200, []),
      'Invalid response for GET /api/rooms/:id (HTTP 200)',
    ],
    [
      new Error('Minified React error #418; visit https://react.dev/errors/418?args[]=x'),
      'Minified React error #418',
    ],
    [new Error('Hello Ana'), '(message withheld)'],
  ])('describes %s without quoting it', async (error, value) => {
    throwUncaught(error)

    const [event] = await waitForEvents(1)
    expect(event?.exception.values[0]?.value).toBe(value)
  })

  it('carries the Debug ID of a script in the stack', async () => {
    const debugId = '11111111-2222-4333-8444-555555555555'
    const script = `${ORIGIN}/_next/static/chunks/debug.js`
    vi.stubGlobal('_sentryDebugIds', { [`Error\n    at ${script}:1:1`]: debugId })
    throwUncaught(withStack(new Error('x'), `run (${script}:1:9)`))

    const [event] = await waitForEvents(1)
    expect(event?.debug_meta).toEqual({
      images: [{ type: 'sourcemap', code_file: script, debug_id: debugId }],
    })
    vi.stubGlobal('_sentryDebugIds', undefined)
  })
})

describe('what is reported', () => {
  it('reports an uncaught error, an unhandled rejection and a boundary error once each', async () => {
    const uncaught = new RangeError('a')
    throwUncaught(uncaught)
    throwUncaught(uncaught)
    rejectUnhandled(new TypeError('b'))
    render(
      <SquadErrorBoundary resetKey="A" fallback="The Lobby could not load">
        <Broken error={new SyntaxError('c')} />
      </SquadErrorBoundary>
    )
    render(
      <BoardErrorBoundary fallback="The board could not load">
        <Broken error={new EvalError('d')} />
      </BoardErrorBoundary>
    )

    expect(screen.getByText('The Lobby could not load')).toBeInTheDocument()
    expect(screen.getByText('The board could not load')).toBeInTheDocument()
    const events = await waitForEvents(4)
    expect(events.map(({ exception }) => exception.values[0])).toMatchObject([
      { type: 'RangeError', mechanism: { type: 'onerror', handled: false } },
      { type: 'TypeError', mechanism: { type: 'onunhandledrejection', handled: false } },
      { type: 'SyntaxError', mechanism: { type: 'boundary', handled: true } },
      { type: 'EvalError', mechanism: { type: 'boundary', handled: true } },
    ])
  })

  it('keeps the page where the error happened when the visitor has moved on', async () => {
    window.history.replaceState(null, '', '/settings?code=x')
    throwUncaught(new Error('a'))
    window.history.replaceState(null, '', '/games')

    const [event] = await waitForEvents(1)
    expect(event?.transaction).toBe('/settings')
  })

  it('sends at most 10 events per page load', async () => {
    for (let index = 0; index < 25; index += 1) throwUncaught(new Error(`loop ${String(index)}`))

    await waitForEvents(10)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(send).toHaveBeenCalledTimes(10)
  })

  it.each([
    'chrome-extension://abcdef/content.js',
    'moz-extension://abcdef/content.js',
    'safari-web-extension://abcdef/content.js',
    'webkit-masked-url://hidden/',
  ])('drops an error thrown by %s, and does not count it', async (script) => {
    for (let index = 0; index < 12; index += 1) {
      throwUncaught(
        withStack(
          new Error('x'),
          `inject (${script}:1:1)`,
          `call (${ORIGIN}/_next/static/a.js:1:1)`
        )
      )
    }
    throwUncaught(withStack(new RangeError('ours'), `run (${ORIGIN}/_next/static/a.js:1:1)`))

    const events = await waitForEvents(1)
    expect(events[0]?.exception.values[0]?.type).toBe('RangeError')
  })

  it('stays silent when Sentry cannot be reached', async () => {
    const rejections = vi.fn()
    process.on('unhandledRejection', rejections)
    send.mockRejectedValue(new TypeError('Failed to fetch'))
    throwUncaught(new Error('a'))

    await waitForEvents(1)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(send).toHaveBeenCalledTimes(1)
    expect(rejections).not.toHaveBeenCalled()
    process.off('unhandledRejection', rejections)
  })
})
