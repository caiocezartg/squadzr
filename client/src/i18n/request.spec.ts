import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCALE_COOKIE, LOCALE_HEADER } from './locales'

/** The request as `next/headers` exposes it to `request.ts`. */
const incoming = vi.hoisted(() => ({
  headers: new Map<string, string>(),
  cookies: new Map<string, string>(),
}))

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve({ get: (name: string) => incoming.headers.get(name) ?? null }),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = incoming.cookies.get(name)
        return value === undefined ? undefined : { name, value }
      },
    }),
}))

// `getRequestConfig` hands back the factory, so the suite can call it as next-intl would.
vi.mock('next-intl/server', () => ({ getRequestConfig: (factory: unknown) => factory }))

async function renderLocale(): Promise<string> {
  const { default: requestConfig } = await import('./request')
  const factory = requestConfig as unknown as (params: object) => Promise<{ locale: string }>
  return (await factory({ requestLocale: Promise.resolve(undefined) })).locale
}

beforeEach(() => {
  incoming.headers.clear()
  incoming.cookies.clear()
})

describe('the request locale', () => {
  it('takes the locale the proxy decided before the cookie and Accept-Language', async () => {
    incoming.headers.set(LOCALE_HEADER, 'pt-BR')
    incoming.headers.set('accept-language', 'en-US')
    incoming.cookies.set(LOCALE_COOKIE, 'en')

    expect(await renderLocale()).toBe('pt-BR')
  })

  it('falls back to the cookie, then Accept-Language, without a usable header', async () => {
    incoming.headers.set(LOCALE_HEADER, 'fr')
    incoming.headers.set('accept-language', 'pt-BR')
    expect(await renderLocale()).toBe('pt-BR')

    incoming.cookies.set(LOCALE_COOKIE, 'en')
    expect(await renderLocale()).toBe('en')
  })

  it('reads English with no header, no cookie and no Accept-Language', async () => {
    expect(await renderLocale()).toBe('en')
  })
})
