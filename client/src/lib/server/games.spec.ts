import { afterEach, describe, expect, it, vi } from 'vitest'
import { API_INTERNAL_URL } from '@/env.server'
import { ApiClientError, ApiContractError } from '@/lib/api-contract'
import { popularGames } from '@/test/fixtures'
import { INDEXABLE_GAME_LIMIT, loadGameBySlug, loadIndexableGames, loadPopularGames } from './games'

type RecordedInit = RequestInit & { next?: { revalidate?: number } }

function stubFetch(response: Response) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function sentInit(fetchMock: ReturnType<typeof stubFetch>): RecordedInit {
  return fetchMock.mock.calls[0]?.[1] as RecordedInit
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('loadPopularGames', () => {
  it('returns the total and the games the response carries, parsed against the contract', async () => {
    const fetchMock = stubFetch(jsonResponse(popularGames))

    await expect(loadPopularGames()).resolves.toEqual(popularGames)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_INTERNAL_URL}/api/games/popular`)
  })

  it('sends no cookie', async () => {
    const fetchMock = stubFetch(jsonResponse(popularGames))

    await loadPopularGames()

    expect(new Headers(sentInit(fetchMock).headers).has('cookie')).toBe(false)
  })

  it('is revalidated every five minutes', async () => {
    const fetchMock = stubFetch(jsonResponse(popularGames))

    await loadPopularGames()

    expect(sentInit(fetchMock).next).toEqual({ revalidate: 300 })
  })

  it('renders without games when the read fails, and logs the failure once', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    stubFetch(jsonResponse({ error: 'INTERNAL', message: 'Database is down' }, 500))

    await expect(loadPopularGames()).resolves.toEqual({ totalGames: 0, games: [] })
    expect(consoleError).toHaveBeenCalledTimes(1)
  })

  it('throws when a 2xx body breaks the contract, so the page does not render a bad list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    stubFetch(jsonResponse({ totalGames: 2, games: [{ game: { id: 'not-a-uuid' } }] }))

    await expect(loadPopularGames()).rejects.toBeInstanceOf(ApiContractError)
  })
})

describe('loadIndexableGames', () => {
  it('reads the popular list with the limit of 20, anonymous and revalidated every five minutes', async () => {
    const fetchMock = stubFetch(jsonResponse(popularGames))

    await expect(loadIndexableGames()).resolves.toEqual(popularGames.games)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_INTERNAL_URL}/api/games/popular?limit=20`)
    expect(new Headers(sentInit(fetchMock).headers).has('cookie')).toBe(false)
    expect(sentInit(fetchMock).next).toEqual({ revalidate: 300 })
  })

  it('keeps the first 20 when the answer is longer', async () => {
    const [entry] = popularGames.games
    const games = Array.from({ length: 25 }, () => entry)
    stubFetch(jsonResponse({ totalGames: 25, games }))

    await expect(loadIndexableGames()).resolves.toHaveLength(INDEXABLE_GAME_LIMIT)
  })

  it.each([
    ['an error status', () => jsonResponse({ error: 'INTERNAL', message: 'Down' }, 500)],
    ['a body that breaks the contract', () => jsonResponse({ games: 'nope' })],
  ])('answers null, and logs it, on %s', async (_case, response) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    stubFetch(response())

    await expect(loadIndexableGames()).resolves.toBeNull()
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('Indexable games read failed'),
      expect.anything()
    )
  })
})

describe('loadGameBySlug', () => {
  const entry = popularGames.games[0]

  it('reads the Listed Game of the slug, anonymous and revalidated every five minutes', async () => {
    const fetchMock = stubFetch(jsonResponse({ game: entry }))

    await expect(loadGameBySlug('lol')).resolves.toEqual({ game: entry })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_INTERNAL_URL}/api/games/slug/lol`)
    expect(new Headers(sentInit(fetchMock).headers).has('cookie')).toBe(false)
    expect(sentInit(fetchMock).next).toEqual({ revalidate: 300 })
  })

  it('answers null for a 404, whatever its body', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    stubFetch(jsonResponse({ error: 'GAME_NOT_FOUND', message: 'Game "x" not found' }, 404))
    await expect(loadGameBySlug('x')).resolves.toBeNull()

    stubFetch(new Response('Not Found', { status: 404 }))
    await expect(loadGameBySlug('x')).resolves.toBeNull()
  })

  it.each([
    ['a 500', () => jsonResponse({ error: 'INTERNAL', message: 'Down' }, 500), ApiClientError],
    [
      'a 429',
      () => jsonResponse({ error: 'RATE_LIMITED', message: 'Slow down' }, 429),
      ApiClientError,
    ],
    ['a 2xx that breaks the contract', () => jsonResponse({ game: null }), ApiContractError],
  ])('throws on %s, so the page never answers 404 for it', async (_case, response, type) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    stubFetch(response())

    await expect(loadGameBySlug('lol')).rejects.toBeInstanceOf(type)
  })
})
