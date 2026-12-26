import { afterEach, describe, expect, it, vi } from 'vitest'
import { API_INTERNAL_URL } from '@/env.server'
import { ApiContractError } from '@/lib/api-contract'
import { jsonResponse, sentInit, stubFetch } from '@/test/fetch-stub'
import { boardSquads } from '@/test/fixtures'
import { loadMySquads } from './my-squads'

const VIEWER = { cookie: 'better-auth.session_token=abc' }

const hosted = boardSquads.rooms[0]!
const joined = boardSquads.rooms[2]!
const MY_SQUADS = { hosted: [hosted], joined: [joined] }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('loadMySquads', () => {
  it('forwards the viewer cookie to Fastify', async () => {
    const fetchMock = stubFetch(jsonResponse(MY_SQUADS))

    await loadMySquads(VIEWER)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_INTERNAL_URL}/api/rooms/my`)
    const headers = new Headers(sentInit(fetchMock).headers)
    expect(headers.get('cookie')).toBe(VIEWER.cookie)
  })

  it('is never cached: the call opts out of the data cache and sets no revalidate', async () => {
    const fetchMock = stubFetch(jsonResponse(MY_SQUADS))

    await loadMySquads(VIEWER)

    expect(sentInit(fetchMock).cache).toBe('no-store')
    expect(sentInit(fetchMock).next).toBeUndefined()
  })

  it('parses the hosted and joined lists', async () => {
    stubFetch(jsonResponse(MY_SQUADS))

    await expect(loadMySquads(VIEWER)).resolves.toEqual(MY_SQUADS)
  })

  it('treats a 401 as signed out', async () => {
    stubFetch(jsonResponse({ error: 'UNAUTHORIZED', message: 'Unauthorized' }, 401))

    await expect(loadMySquads(VIEWER)).resolves.toBeNull()
  })

  it('throws when the list breaks the contract', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    stubFetch(jsonResponse({ hosted: [{ ...hosted, maxPlayers: 'five' }], joined: [] }))

    await expect(loadMySquads(VIEWER)).rejects.toBeInstanceOf(ApiContractError)
  })

  it('throws on a failure that is not a 401', async () => {
    stubFetch(jsonResponse({ error: 'INTERNAL_ERROR', message: 'Database unavailable' }, 500))

    await expect(loadMySquads(VIEWER)).rejects.toThrow('Database unavailable')
  })
})
