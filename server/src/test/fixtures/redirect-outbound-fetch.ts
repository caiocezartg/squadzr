// Preloaded into the production entry point by `production-process.ts`: no test reaches a third party, and
// a test sees the exact headers each one would have received.
const origin = process.env.FAKE_OUTBOUND_ORIGIN
const realFetch = globalThis.fetch

globalThis.fetch = Object.assign(
  (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (url.hostname === '127.0.0.1') return realFetch(input, init)
    return realFetch(`${origin}/outbound/${url.hostname}${url.pathname}`, init)
  },
  { preconnect: realFetch.preconnect }
)

process.stdin.on('data', (chunk) => {
  if (String(chunk).includes('SIGTERM')) process.emit('SIGTERM')
})
process.stdin.unref()
