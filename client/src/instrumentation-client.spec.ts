import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const loadSdk = vi.fn()
const send = vi.fn(async () => new Response('{}'))
let stopListening: () => void

/** Runs the browser entry as a build with this DSN would. */
async function openPage(dsn: string | undefined): Promise<void> {
  vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', dsn)
  vi.resetModules()
  vi.doMock('@sentry/browser', async (importOriginal) => {
    loadSdk()
    return importOriginal()
  })
  await import('./instrumentation-client')
}

beforeEach(() => {
  loadSdk.mockClear()
  send.mockClear()
  vi.stubGlobal('fetch', send)
  // The entry listens for as long as the page lives; here each test is a page.
  const added: [string, EventListener][] = []
  const add = window.addEventListener.bind(window)
  vi.spyOn(window, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      added.push([type, listener as EventListener])
      add(type, listener)
    }
  )
  stopListening = () =>
    added.forEach(([type, listener]) => window.removeEventListener(type, listener))
})

afterEach(() => {
  stopListening()
  vi.unstubAllEnvs()
  vi.doUnmock('@sentry/browser')
  vi.restoreAllMocks()
})

describe('browser entry', () => {
  it.each([undefined, ''])(
    'loads no SDK and listens to nothing when the DSN is %j',
    async (dsn) => {
      await openPage(dsn)

      expect(window.addEventListener).not.toHaveBeenCalled()
      await new Promise((resolve) => setTimeout(resolve, 1_100))
      expect(loadSdk).not.toHaveBeenCalled()
      expect(send).not.toHaveBeenCalled()
    }
  )

  it('reports an error with a DSN', async () => {
    await openPage('https://publickey@sentry.test/42')
    // Loaded before the measured wait: the SDK is slow to load on a busy machine.
    await import('./lib/error-reporting/sentry')
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('x') }))

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
  })

  it('refuses a DSN that is not one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await expect(openPage('sentry.test')).rejects.toThrow('Invalid environment variables')
  })
})
