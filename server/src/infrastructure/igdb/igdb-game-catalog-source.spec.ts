import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeClock } from '@test/harness/clock'
import recordedPage from '@test/fixtures/igdb-recorded-page.json'
import {
  IgdbGameCatalogSource,
  IgdbRequestError,
  isSearchableAlternativeName,
} from './igdb-game-catalog-source'
import type { PopularityChart } from './popularity-chart-ranks'

// CCC-90: the IGDB adapter is the only code that talks to IGDB. These tests stub
// `fetch` (as the Discord sign-in suite does) and inject a clock, so neither the
// network nor real time is involved.

const NOW = new Date('2026-10-23T12:00:00.000Z')
const RELEASED_BEFORE_SECONDS = Math.floor(NOW.getTime() / 1000)
const DAY_MS = 24 * 60 * 60 * 1000
const TOKEN_URL = 'https://id.twitch.tv/oauth2/token'
const GAMES_URL = 'https://api.igdb.com/v4/games'
const PRIMITIVES_URL = 'https://api.igdb.com/v4/popularity_primitives'
const EXTERNAL_URL = 'https://api.igdb.com/v4/external_games'
const STEAM_URL = 'https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/'
const TWITCH_URL = 'https://api.twitch.tv/helix/games/top'
const PAGE_SIZE = 500

interface RecordedRequest {
  readonly url: string
  readonly init: RequestInit
  readonly at: number
}

type Responder = (request: RecordedRequest, index: number) => Response | Promise<Response>

interface HarnessOptions {
  readonly curatedIgdbIds?: readonly number[]
  /** Answers the popularity primitives requests; no signals by default. */
  readonly primitives?: Responder
  /** Answer the chart requests; by default the charts hold no game of the catalog. */
  readonly steam?: Responder
  readonly external?: Responder
  readonly twitch?: Responder
}

function tokenResponse(): Response {
  return Response.json({
    access_token: 'app-access-token',
    expires_in: 3_600,
    token_type: 'bearer',
  })
}

function game(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 2000,
    name: 'Game 2000',
    slug: 'game-2000',
    cover: { id: 9000, image_id: 'cover-2000' },
    genres: [{ id: 12, name: 'Role-playing (RPG)', slug: 'role-playing-rpg' }],
    multiplayer_modes: [{ onlinecoopmax: 4, onlinemax: 8 }],
    first_release_date: 1_600_000_000,
    ...overrides,
  }
}

/** Steam's chart as Steam answers it: app ids, most played first. */
function steamChart(...appIds: readonly number[]): Response {
  return Response.json({
    response: {
      rollup_date: 1_766_448_000,
      ranks: appIds.map((appid, index) => ({ rank: index + 1, appid, peak_in_game: 1 })),
    },
  })
}

/** One page of Twitch's top games; an empty string is a category IGDB does not know. */
function twitchPage(igdbIds: readonly string[], cursor?: string): Response {
  return Response.json({
    data: igdbIds.map((igdbId, index) => ({ id: String(index), name: 'x', igdb_id: igdbId })),
    pagination: cursor ? { cursor } : {},
  })
}

/** Every batch of one run put together. */
async function fetchAll(source: IgdbGameCatalogSource) {
  const candidates = []
  const batches = []
  let invalid = 0
  for await (const batch of source.fetchCandidates()) {
    batches.push(batch.candidates.map((candidate) => candidate.igdbId))
    candidates.push(...batch.candidates)
    invalid += batch.invalid
  }
  return { candidates, invalid, batches }
}

function createHarness(respond: Responder, options: HarnessOptions = {}) {
  const clock = new FakeClock(NOW)
  const requests: RecordedRequest[] = []
  const sleeps: number[] = []
  const chartFailures: { chart: PopularityChart; error: unknown }[] = []

  const fetch = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const request = { url, init, at: clock.now().getTime() }
    requests.push(request)
    const index = requests.length - 1
    if (url === PRIMITIVES_URL)
      return (options.primitives ?? (() => Response.json([])))(request, index)
    if (url === STEAM_URL) return (options.steam ?? (() => steamChart(1)))(request, index)
    if (url === EXTERNAL_URL) return (options.external ?? (() => Response.json([])))(request, index)
    if (url.startsWith(TWITCH_URL))
      return (options.twitch ?? (() => twitchPage([''])))(request, index)
    return respond(request, index)
  })
  vi.stubGlobal('fetch', fetch)

  const source = new IgdbGameCatalogSource({
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    curatedIgdbIds: options.curatedIgdbIds ?? [],
    clock,
    sleep: async (ms) => {
      sleeps.push(ms)
      clock.advance(ms)
    },
    onChartFailure: (chart, error) => chartFailures.push({ chart, error }),
  })

  return { clock, requests, sleeps, source, fetch, chartFailures }
}

function tokenRequests(requests: readonly RecordedRequest[]): RecordedRequest[] {
  return requests.filter((request) => request.url === TOKEN_URL)
}

function gamesRequests(requests: readonly RecordedRequest[]): RecordedRequest[] {
  return requests.filter((request) => request.url === GAMES_URL)
}

function primitivesRequests(requests: readonly RecordedRequest[]): RecordedRequest[] {
  return requests.filter((request) => request.url === PRIMITIVES_URL)
}

function bodyOf(request: RecordedRequest): string {
  return String(request.init.body)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('IgdbGameCatalogSource', () => {
  it('requests one app access token per run and maps a game, including both cover URLs', async () => {
    const harness = createHarness(
      (request) => (request.url === TOKEN_URL ? tokenResponse() : Response.json([game()])),
      {
        primitives: () =>
          Response.json([{ id: 1, game_id: 2000, popularity_type: 3, value: 12.5 }]),
      }
    )

    const result = await fetchAll(harness.source)

    expect(tokenRequests(harness.requests)).toHaveLength(1)
    const token = tokenRequests(harness.requests)[0]!
    expect(token.init.method).toBe('POST')
    const tokenBody = new URLSearchParams(bodyOf(token))
    expect(tokenBody.get('client_id')).toBe('test-client-id')
    expect(tokenBody.get('client_secret')).toBe('test-client-secret')
    expect(tokenBody.get('grant_type')).toBe('client_credentials')

    const page = gamesRequests(harness.requests)[0]!
    expect(page.init.method).toBe('POST')
    expect(new Headers(page.init.headers).get('Client-ID')).toBe('test-client-id')
    expect(new Headers(page.init.headers).get('Authorization')).toBe('Bearer app-access-token')

    expect(result.candidates).toEqual([
      {
        igdbId: 2000,
        name: 'Game 2000',
        slug: 'game-2000',
        genres: [{ slug: 'role-playing-rpg', name: 'Role-playing (RPG)' }],
        platforms: [],
        aliases: [],
        coverUrl: 'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/cover-2000.jpg',
        thumbnailUrl: 'https://images.igdb.com/igdb/image/upload/t_cover_small_2x/cover-2000.jpg',
        multiplayer: { onlineCoopMax: 4, onlineMax: 8 },
        popularitySignals: { playing: 12.5, steamRank: null, twitchRank: null },
        details: {
          summary: null,
          releaseDate: '2020-09-13',
          developers: [],
          gameModes: [],
          perspectives: [],
          screenshots: [],
          trailerVideoId: null,
          links: { officialSite: null, steam: null },
          similarIgdbIds: [],
        },
      },
    ])
    expect(result.invalid).toBe(0)
  })

  it('asks for the details in the games query itself and maps them onto the candidate', async () => {
    const harness = createHarness(
      (request) =>
        request.url === TOKEN_URL
          ? tokenResponse()
          : Response.json([
              game({
                summary: 'A game.',
                involved_companies: [{ developer: true, company: { name: 'Valve' } }],
                similar_games: [7313],
              }),
            ]),
      { curatedIgdbIds: [2000] }
    )

    const { candidates } = await fetchAll(harness.source)

    expect(candidates[0]?.details).toMatchObject({
      summary: 'A game.',
      developers: ['Valve'],
      similarIgdbIds: [7313],
    })
    for (const request of gamesRequests(harness.requests)) {
      const fields = /^fields ([^;]+);/.exec(bodyOf(request))?.[1]?.split(',')
      expect(fields).toEqual(
        expect.arrayContaining([
          'summary',
          'first_release_date',
          'involved_companies.developer',
          'involved_companies.company.name',
          'game_modes.slug',
          'game_modes.name',
          'player_perspectives.slug',
          'player_perspectives.name',
          'screenshots.image_id',
          'artworks.image_id',
          'videos.video_id',
          'videos.name',
          'websites.url',
          'websites.type',
          'similar_games',
        ])
      )
    }
    // The filtered page and the curated page: no request per game.
    expect(gamesRequests(harness.requests)).toHaveLength(2)
  })

  it('pages in batches of 500 until a short page, with one token for the whole run', async () => {
    const firstPage = Array.from({ length: PAGE_SIZE }, (_, index) =>
      game({ id: 3000 + index, name: `Game ${3000 + index}`, slug: `game-${3000 + index}` })
    )
    const harness = createHarness((request) => {
      if (request.url === TOKEN_URL) return tokenResponse()
      return bodyOf(request).includes('offset 0;')
        ? Response.json(firstPage)
        : Response.json([game({ id: 9999, name: 'Last Game', slug: 'last-game' })])
    })

    const { candidates } = await fetchAll(harness.source)

    const pages = gamesRequests(harness.requests)
    expect(pages).toHaveLength(2)
    expect(bodyOf(pages[0]!)).toContain('offset 0;')
    expect(bodyOf(pages[1]!)).toContain('offset 500;')
    expect(candidates).toHaveLength(PAGE_SIZE + 1)
    expect(candidates.at(-1)?.igdbId).toBe(9999)
    expect(tokenRequests(harness.requests)).toHaveLength(1)
  })

  it('paces requests at or below 4 per second, measured with the injected clock', async () => {
    const harness = createHarness((request) => {
      if (request.url === TOKEN_URL) return tokenResponse()
      return bodyOf(request).includes('offset 0;')
        ? Response.json(Array.from({ length: PAGE_SIZE }, (_, index) => game({ id: 4000 + index })))
        : Response.json([game({ id: 9999 })])
    })

    await fetchAll(harness.source)

    // Token, the external games of the Steam chart, the Twitch chart, two games pages and their
    // popularity primitives (500 ids = 2 batches, then 1). Steam itself is not IGDB's to pace.
    const instants = harness.requests
      .filter((request) => request.url !== STEAM_URL)
      .map((request) => request.at)
    expect(instants).toHaveLength(8)
    for (let index = 1; index < instants.length; index += 1) {
      expect(instants[index]! - instants[index - 1]!).toBeGreaterThanOrEqual(250)
    }
    expect(harness.sleeps).toEqual([250, 250, 250, 250, 250, 250, 250])
  })

  it('retries 429 and 5xx with bounded backoff, then succeeds', async () => {
    let attempts = 0
    const harness = createHarness((request) => {
      if (request.url === TOKEN_URL) return tokenResponse()
      attempts += 1
      if (attempts === 1) return new Response('slow down', { status: 429 })
      if (attempts === 2) return new Response('unavailable', { status: 503 })
      return Response.json([game()])
    })

    const { candidates } = await fetchAll(harness.source)

    expect(attempts).toBe(3)
    expect(candidates).toHaveLength(1)
    // 250ms is the pacing wait before each chart, the first page and the popularity
    // primitives; 500ms and 1000ms are backoff.
    expect(harness.sleeps).toEqual([250, 250, 250, 500, 1_000, 250])
  })

  it('fails after the retry budget when a page keeps returning 429', async () => {
    let attempts = 0
    const harness = createHarness((request) => {
      if (request.url === TOKEN_URL) return tokenResponse()
      attempts += 1
      return new Response('slow down', { status: 429 })
    })

    await expect(fetchAll(harness.source)).rejects.toMatchObject({
      name: 'IgdbRequestError',
      status: 429,
    })

    expect(attempts).toBe(4)
    expect(harness.sleeps).toEqual([250, 250, 250, 500, 1_000, 2_000])
  })

  it('fails immediately on a status that is neither 429 nor 5xx', async () => {
    let attempts = 0
    const harness = createHarness((request) => {
      if (request.url === TOKEN_URL) return tokenResponse()
      attempts += 1
      return new Response('unauthorized', { status: 401 })
    })

    await expect(fetchAll(harness.source)).rejects.toEqual(
      new IgdbRequestError(GAMES_URL, 401, 'unauthorized')
    )
    expect(attempts).toBe(1)
  })

  it('asks for every released multiplayer game, without theme 42, and the curated ids', async () => {
    const harness = createHarness(
      (request) => {
        if (request.url === TOKEN_URL) return tokenResponse()
        return bodyOf(request).includes('where id =')
          ? Response.json([game({ id: 1036, name: 'Curated Game', slug: 'curated-game' })])
          : Response.json([])
      },
      { curatedIgdbIds: [1036, 235_288] }
    )

    const { candidates } = await fetchAll(harness.source)

    const [filtered, curated] = gamesRequests(harness.requests)
    expect(bodyOf(filtered!)).toContain(
      `where game_modes = (2,3,5,6) & game_type = (0,4,8,9,10) & version_parent = null & cover != null & slug != null & first_release_date < ${RELEASED_BEFORE_SECONDS} & themes != (42);`
    )
    expect(bodyOf(filtered!)).not.toContain('total_rating_count >=')
    expect(bodyOf(filtered!)).not.toContain('hypes')
    expect(bodyOf(filtered!)).toContain('limit 500;')
    expect(bodyOf(filtered!)).toContain('sort id asc;')

    expect(bodyOf(curated!)).toContain('where id = (1036,235288);')
    expect(bodyOf(curated!)).not.toContain('themes')

    expect(candidates.map((candidate) => candidate.igdbId)).toEqual([1036])
  })

  it('reads the clock once per run, so every page filters on the same release bound', async () => {
    const firstPage = Array.from({ length: PAGE_SIZE }, (_, index) =>
      game({ id: 6000 + index, name: `Game ${6000 + index}`, slug: `game-${6000 + index}` })
    )
    const harness = createHarness((request) => {
      if (request.url === TOKEN_URL) return tokenResponse()
      const isFirstPage = bodyOf(request).includes('offset 0;')
      // Time moves on between the pages; the second one must not see it.
      if (isFirstPage) harness.clock.advance(2 * DAY_MS)
      return isFirstPage ? Response.json(firstPage) : Response.json([game({ id: 9998 })])
    })

    await fetchAll(harness.source)

    const pages = gamesRequests(harness.requests)
    expect(pages).toHaveLength(2)
    for (const page of pages) {
      expect(bodyOf(page)).toContain(`first_release_date < ${RELEASED_BEFORE_SECONDS} &`)
    }
  })

  it('hands over one batch per page, and no game twice when the curated query repeats it', async () => {
    const firstPage = Array.from({ length: PAGE_SIZE }, (_, index) =>
      game({ id: 7000 + index, name: `Game ${7000 + index}`, slug: `game-${7000 + index}` })
    )
    const harness = createHarness(
      (request) => {
        if (request.url === TOKEN_URL) return tokenResponse()
        if (bodyOf(request).includes('where id =')) {
          return Response.json([game({ id: 7000 }), game({ id: 8000 })])
        }
        return bodyOf(request).includes('offset 0;')
          ? Response.json(firstPage)
          : Response.json([game({ id: 7999 })])
      },
      { curatedIgdbIds: [7000, 8000] }
    )

    const { batches } = await fetchAll(harness.source)

    expect(batches.map((batch) => batch.length)).toEqual([PAGE_SIZE, 1, 1])
    expect(batches[2]).toEqual([8000])
  })

  it('maps a recorded page and counts the candidates missing their name, slug or cover', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL ? tokenResponse() : Response.json(recordedPage)
    )

    const result = await fetchAll(harness.source)

    expect(result.candidates).toHaveLength(6)
    expect(result.candidates[0]).toEqual({
      igdbId: 5,
      name: "Baldur's Gate",
      slug: 'baldur-s-gate',
      genres: [{ slug: 'role-playing-rpg', name: 'Role-playing (RPG)' }],
      platforms: [],
      aliases: [],
      coverUrl: 'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co20gb.jpg',
      thumbnailUrl: 'https://images.igdb.com/igdb/image/upload/t_cover_small_2x/co20gb.jpg',
      multiplayer: { onlineCoopMax: null, onlineMax: null },
      popularitySignals: { playing: null, steamRank: null, twitchRank: null },
      // Recorded before the detail fields existed: only the release date is there.
      details: {
        summary: null,
        releaseDate: '1998-12-21',
        developers: [],
        gameModes: [],
        perspectives: [],
        screenshots: [],
        trailerVideoId: null,
        links: { officialSite: null, steam: null },
        similarIgdbIds: [],
      },
    })
    // The recorded page has online co-op but no online maximum.
    expect(result.candidates[1]).toMatchObject({
      igdbId: 6,
      multiplayer: { onlineCoopMax: 6, onlineMax: null },
    })
    // The recorded page's no-genres record survives with an empty list and
    // unknown multiplayer capacity; only name, slug or cover are required.
    expect(result.candidates[5]).toMatchObject({
      igdbId: 134710,
      genres: [],
      multiplayer: { onlineCoopMax: null, onlineMax: null },
      popularitySignals: { playing: null, steamRank: null, twitchRank: null },
    })
    expect(result.invalid).toBe(3)
  })

  it('reads the alternative names of a recorded page: present, empty and absent', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL ? tokenResponse() : Response.json(recordedPage)
    )

    const { candidates } = await fetchAll(harness.source)

    const aliasesOf = (igdbId: number) =>
      candidates.find((candidate) => candidate.igdbId === igdbId)?.aliases
    expect(aliasesOf(134710)).toEqual(['GTAO', 'GTA Online'])
    expect(aliasesOf(6)).toEqual([])
    expect(aliasesOf(5)).toEqual([])
  })

  it('asks IGDB for the alternative names of every game', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL ? tokenResponse() : Response.json([game()])
    )

    await fetchAll(harness.source)

    expect(bodyOf(gamesRequests(harness.requests)[0]!)).toContain(',alternative_names.name,')
  })

  it('keeps the trimmed alternative names and drops the blank and null ones', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL
        ? tokenResponse()
        : Response.json([
            game({
              id: 91,
              alternative_names: [
                { id: 1, name: '  LoL ' },
                { id: 2, name: '   ' },
                { id: 3, name: null },
                { id: 4 },
                { id: 5, name: 'Legends' },
              ],
            }),
            game({ id: 92, name: 'Game 92', slug: 'game-92', alternative_names: null }),
          ])
    )

    const { candidates } = await fetchAll(harness.source)

    expect(candidates.map((candidate) => [candidate.igdbId, candidate.aliases])).toEqual([
      [91, ['LoL', 'Legends']],
      [92, []],
    ])
  })

  it('drops executable names and paths from the alternative names, and keeps the acronyms', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL
        ? tokenResponse()
        : Response.json([
            game({
              id: 94,
              alternative_names: [
                { id: 1, name: 'CS2' },
                { id: 2, name: 'cs2.exe' },
                { id: 3, name: 'RainbowSix.exe' },
                { id: 4, name: 'R6S' },
                { id: 5, name: 'DeadByDaylight.exe' },
                { id: 6, name: 'DBD' },
                { id: 7, name: 'TslGame\\Binaries\\Win64\\ExecPubg.exe' },
                { id: 8, name: ' Steam/Linux.sh ' },
              ],
            }),
          ])
    )

    const { candidates } = await fetchAll(harness.source)

    expect(candidates[0]?.aliases).toEqual(['CS2', 'R6S', 'DBD'])
  })

  it('fails the run when a games page carries a malformed alternative_names list', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL
        ? tokenResponse()
        : Response.json([game({ id: 93, alternative_names: ['CS2'] })])
    )

    await expect(fetchAll(harness.source)).rejects.toThrow('Invalid IGDB games page')
  })

  it('asks IGDB for the platform ids of every game', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL ? tokenResponse() : Response.json([game()])
    )

    await fetchAll(harness.source)

    expect(bodyOf(gamesRequests(harness.requests)[0]!)).toContain(',platforms,')
  })

  it('maps IGDB platform ids to the supported platforms, deduplicated and in display order', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL
        ? tokenResponse()
        : Response.json([
            // Windows, Mac and Linux collapse into one PC; PS3 (9), Xbox 360 (12) and
            // Wii U (41) are not in the list; the order of IGDB is not the display order.
            game({ id: 61, platforms: [130, 39, 6, 14, 3, 48, 9, 12, 41, 169, 167, 34, 49, 508] }),
          ])
    )

    const { candidates } = await fetchAll(harness.source)

    expect(candidates[0]?.platforms).toEqual([
      'pc',
      'ps5',
      'ps4',
      'xbox-series',
      'xbox-one',
      'switch-2',
      'switch',
      'mobile',
    ])
  })

  it('keeps a game with no supported platform, with an empty list', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL
        ? tokenResponse()
        : Response.json([
            game({ id: 71, platforms: [9, 12, 41] }),
            game({ id: 72, name: 'Game 72', slug: 'game-72', platforms: [] }),
            game({ id: 73, name: 'Game 73', slug: 'game-73', platforms: null }),
            game({ id: 74, name: 'Game 74', slug: 'game-74' }),
          ])
    )

    const result = await fetchAll(harness.source)

    expect(result.candidates.map((candidate) => [candidate.igdbId, candidate.platforms])).toEqual([
      [71, []],
      [72, []],
      [73, []],
      [74, []],
    ])
    expect(result.invalid).toBe(0)
  })

  it('fails the run when a games page carries a malformed platforms list', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL
        ? tokenResponse()
        : Response.json([game({ id: 81, platforms: ['pc'] })])
    )

    await expect(fetchAll(harness.source)).rejects.toThrow('Invalid IGDB games page')
  })

  it('queries the Playing primitives of the candidates with the run token', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL
        ? tokenResponse()
        : Response.json([game({ id: 11 }), game({ id: 12, name: 'Game 12', slug: 'game-12' })])
    )

    await fetchAll(harness.source)

    const [primitives] = primitivesRequests(harness.requests)
    expect(primitivesRequests(harness.requests)).toHaveLength(1)
    expect(primitives!.init.method).toBe('POST')
    expect(new Headers(primitives!.init.headers).get('Client-ID')).toBe('test-client-id')
    expect(new Headers(primitives!.init.headers).get('Authorization')).toBe(
      'Bearer app-access-token'
    )
    expect(bodyOf(primitives!)).toBe(
      'fields game_id,popularity_type,value; where popularity_type = 3 & game_id = (11,12); limit 500; offset 0; sort id asc;'
    )
    expect(tokenRequests(harness.requests)).toHaveLength(1)
  })

  it('splits the primitives query into batches of at most 250 ids', async () => {
    const harness = createHarness((request) => {
      if (request.url === TOKEN_URL) return tokenResponse()
      return bodyOf(request).includes('offset 0;')
        ? Response.json(Array.from({ length: PAGE_SIZE }, (_, index) => game({ id: 100 + index })))
        : Response.json([game({ id: 700 })])
    })

    await fetchAll(harness.source)

    const batches = primitivesRequests(harness.requests).map((request) => {
      const ids = /game_id = \(([\d,]+)\)/.exec(bodyOf(request))![1]!.split(',')
      return ids.length
    })
    expect(batches).toEqual([250, 250, 1])
  })

  it('pages a primitives batch until a short page, so rows past the 500-row limit are kept', async () => {
    const harness = createHarness(
      (request) =>
        request.url === TOKEN_URL
          ? tokenResponse()
          : Response.json([game({ id: 51 }), game({ id: 52, name: 'Game 52', slug: 'game-52' })]),
      {
        primitives: (request) =>
          bodyOf(request).includes('offset 0;')
            ? Response.json(
                Array.from({ length: PAGE_SIZE }, (_, index) => ({
                  game_id: 51,
                  popularity_type: 3,
                  value: index,
                }))
              )
            : Response.json([{ game_id: 52, popularity_type: 3, value: 4_000 }]),
      }
    )

    const { candidates } = await fetchAll(harness.source)

    expect(
      primitivesRequests(harness.requests).map(
        (request) => /offset (\d+);/.exec(bodyOf(request))![1]
      )
    ).toEqual(['0', '500'])
    expect(candidates.map((candidate) => [candidate.igdbId, candidate.popularitySignals])).toEqual([
      [51, { playing: PAGE_SIZE - 1, steamRank: null, twitchRank: null }],
      [52, { playing: 4_000, steamRank: null, twitchRank: null }],
    ])
  })

  it('does not query primitives for games that were dropped as invalid or when there are none', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL
        ? tokenResponse()
        : Response.json([game({ id: 21, cover: null }), game({ id: 22, name: null })])
    )

    const result = await fetchAll(harness.source)

    expect(result.candidates).toEqual([])
    expect(result.invalid).toBe(2)
    expect(primitivesRequests(harness.requests)).toHaveLength(0)
  })

  it('maps each game to its own signals, with null for the ones it does not have', async () => {
    const harness = createHarness(
      (request) =>
        request.url === TOKEN_URL
          ? tokenResponse()
          : Response.json([31, 32, 33, 34].map((id) => game({ id, slug: `game-${id}` }))),
      {
        primitives: () =>
          Response.json([
            { game_id: 31, popularity_type: 3, value: 80.25 },
            { game_id: 32, popularity_type: 3, value: 5 },
            { game_id: 999, popularity_type: 3, value: 1 },
            { game_id: 34, popularity_type: 1, value: 77 },
          ]),
        steam: () => steamChart(730, 570),
        external: () =>
          Response.json([
            { game: 33, uid: '730' },
            { game: 31, uid: '570' },
          ]),
        twitch: () => twitchPage(['', '32', '31']),
      }
    )

    const { candidates } = await fetchAll(harness.source)

    expect(candidates.map((candidate) => [candidate.igdbId, candidate.popularitySignals])).toEqual([
      [31, { playing: 80.25, steamRank: 2, twitchRank: 3 }],
      [32, { playing: 5, steamRank: null, twitchRank: 2 }],
      [33, { playing: null, steamRank: 1, twitchRank: null }],
      [34, { playing: null, steamRank: null, twitchRank: null }],
    ])
  })

  it('keeps the highest value when a game has several Playing rows', async () => {
    const harness = createHarness(
      (request) =>
        request.url === TOKEN_URL ? tokenResponse() : Response.json([game({ id: 41 })]),
      {
        primitives: () =>
          Response.json([
            { game_id: 41, popularity_type: 3, value: 10 },
            { game_id: 41, popularity_type: 3, value: 90.5 },
            { game_id: 41, popularity_type: 3, value: 30 },
          ]),
      }
    )

    const { candidates } = await fetchAll(harness.source)

    expect(candidates[0]?.popularitySignals.playing).toBe(90.5)
  })

  describe('the Steam chart', () => {
    const catalog = (request: RecordedRequest) =>
      request.url === TOKEN_URL ? tokenResponse() : Response.json([game({ id: 61 })])

    it('reads it without credentials and maps its app ids with IGDB external games', async () => {
      const harness = createHarness(catalog, {
        steam: () => steamChart(730, 570),
        external: () => Response.json([{ game: 61, uid: '570' }]),
      })

      const { candidates } = await fetchAll(harness.source)

      const steam = harness.requests.find((request) => request.url === STEAM_URL)!
      expect(new Headers(steam.init.headers).has('Authorization')).toBe(false)
      const external = harness.requests.find((request) => request.url === EXTERNAL_URL)!
      expect(bodyOf(external)).toBe(
        'fields game,uid; where external_game_source = 1 & uid = ("730","570"); limit 500; sort id asc;'
      )
      expect(new Headers(external.init.headers).get('Authorization')).toBe(
        'Bearer app-access-token'
      )
      expect(candidates[0]?.popularitySignals.steamRank).toBe(2)
    })

    it('keeps the best place of a game with several app ids, and ignores rows without a game', async () => {
      const harness = createHarness(catalog, {
        steam: () => steamChart(10, 20, 30),
        external: () =>
          Response.json([
            { game: 61, uid: '30' },
            { game: 61, uid: '20' },
            { uid: '10' },
            { game: 62 },
          ]),
      })

      const { candidates } = await fetchAll(harness.source)

      expect(candidates[0]?.popularitySignals.steamRank).toBe(2)
    })
  })

  describe('the Twitch chart', () => {
    const catalog = (request: RecordedRequest) =>
      request.url === TOKEN_URL
        ? tokenResponse()
        : Response.json([71, 72, 73].map((id) => game({ id, slug: `game-${id}` })))

    /** 100 places of games the catalog does not have, with `entries` put at their positions. */
    const page = (entries: Readonly<Record<number, string>>) =>
      Array.from({ length: 100 }, (_, index) => entries[index] ?? String(100_000 + index))

    it('follows the cursor down to place 500, with the run token', async () => {
      let pages = 0
      const harness = createHarness(catalog, {
        twitch: () => {
          pages += 1
          if (pages === 1) return twitchPage(page({ 0: '', 1: '71' }), 'second')
          if (pages === 5) return twitchPage(page({ 99: '72' }), 'sixth')
          return twitchPage(page({}), 'next')
        },
      })

      const { candidates } = await fetchAll(harness.source)

      const requests = harness.requests.filter((request) => request.url.startsWith(TWITCH_URL))
      expect(requests).toHaveLength(5)
      expect(requests[0]!.url).toBe(`${TWITCH_URL}?first=100`)
      expect(requests[1]!.url).toBe(`${TWITCH_URL}?first=100&after=second`)
      expect(new Headers(requests[0]!.init.headers).get('Client-ID')).toBe('test-client-id')
      expect(new Headers(requests[0]!.init.headers).get('Authorization')).toBe(
        'Bearer app-access-token'
      )
      expect(candidates.map((candidate) => candidate.popularitySignals.twitchRank)).toEqual([
        2,
        500,
        null,
      ])
    })

    it('stops where the chart ends, and keeps the best place of a repeated game', async () => {
      const harness = createHarness(catalog, {
        twitch: () => twitchPage(['73', '', '73']),
      })

      const { candidates } = await fetchAll(harness.source)

      expect(harness.requests.filter((request) => request.url.startsWith(TWITCH_URL))).toHaveLength(
        1
      )
      expect(candidates[2]?.popularitySignals.twitchRank).toBe(1)
    })
  })

  describe('a chart that cannot be read', () => {
    const catalog = (request: RecordedRequest) =>
      request.url === TOKEN_URL ? tokenResponse() : Response.json([game({ id: 81 })])
    const bothCharts = {
      primitives: () => Response.json([{ game_id: 81, popularity_type: 3, value: 2 }]),
      steam: () => steamChart(730),
      external: () => Response.json([{ game: 81, uid: '730' }]),
      twitch: () => twitchPage(['81']),
    } satisfies HarnessOptions
    const offline = () => {
      throw new TypeError('fetch failed')
    }

    it.each<[string, HarnessOptions]>([
      ['is down', { steam: () => new Response('down', { status: 503 }) }],
      ['cannot be reached', { steam: offline }],
      ['changes its shape', { steam: () => Response.json({ response: {} }) }],
      ['comes back empty', { steam: () => steamChart() }],
      ['answers no JSON', { steam: () => new Response('<html>') }],
      ['cannot be mapped to IGDB', { external: () => new Response('no', { status: 400 }) }],
      ['is mapped by an answer of another shape', { external: () => Response.json({}) }],
    ])('goes on without the Steam signal when Steam %s', async (_case, broken) => {
      const harness = createHarness(catalog, { ...bothCharts, ...broken })

      const { candidates } = await fetchAll(harness.source)

      expect(candidates[0]?.popularitySignals).toEqual({
        playing: 2,
        steamRank: null,
        twitchRank: 1,
      })
      expect(harness.chartFailures.map((failure) => failure.chart)).toEqual(['steam'])
    })

    it.each<[string, Responder]>([
      ['is down', () => new Response('down', { status: 500 })],
      ['refuses the request', () => new Response('no', { status: 401 })],
      ['cannot be reached', offline],
      ['changes its shape', () => Response.json({ data: [{ id: '1' }] })],
      ['comes back empty', () => twitchPage([])],
    ])('goes on without the Twitch signal when Twitch %s', async (_case, twitch) => {
      const harness = createHarness(catalog, { ...bothCharts, twitch })

      const { candidates } = await fetchAll(harness.source)

      expect(candidates[0]?.popularitySignals).toEqual({
        playing: 2,
        steamRank: 1,
        twitchRank: null,
      })
      expect(harness.chartFailures.map((failure) => failure.chart)).toEqual(['twitch'])
    })

    it.each<[PopularityChart, string, HarnessOptions]>([
      ['steam', 'IGDB maps none of its ids', { external: () => Response.json([]) }],
      ['twitch', 'every igdb_id is empty', { twitch: () => twitchPage(['', '']) }],
    ])('counts the %s chart as failed when %s', async (chart, _case, answer) => {
      const harness = createHarness(catalog, { ...bothCharts, ...answer })

      const { candidates } = await fetchAll(harness.source)

      expect(candidates[0]?.popularitySignals).toEqual({
        playing: 2,
        steamRank: chart === 'steam' ? null : 1,
        twitchRank: chart === 'twitch' ? null : 1,
      })
      expect(
        harness.chartFailures.map((failure) => [failure.chart, (failure.error as Error).message])
      ).toEqual([[chart, `The ${chart} chart answered without any IGDB game`]])
    })

    it('drops the whole Twitch chart when a later page fails', async () => {
      let pages = 0
      const harness = createHarness(catalog, {
        ...bothCharts,
        twitch: () => {
          pages += 1
          return pages === 1 ? twitchPage(['81'], 'next') : new Response('no', { status: 400 })
        },
      })

      const { candidates } = await fetchAll(harness.source)

      expect(candidates[0]?.popularitySignals.twitchRank).toBeNull()
      expect(harness.chartFailures.map((failure) => failure.chart)).toEqual(['twitch'])
    })

    it('warns on the console when nobody else listens', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const harness = createHarness(catalog, { steam: offline, twitch: offline })
      const source = new IgdbGameCatalogSource({
        clientId: 'test-client-id',
        clientSecret: 'test-client-secret',
        curatedIgdbIds: [],
        clock: harness.clock,
        sleep: async (ms) => harness.clock.advance(ms),
      })

      const { candidates } = await fetchAll(source)

      expect(candidates).toHaveLength(1)
      expect(warn).toHaveBeenCalledTimes(2)
      warn.mockRestore()
    })
  })

  it('fails when a primitives page is malformed', async () => {
    const harness = createHarness(
      (request) => (request.url === TOKEN_URL ? tokenResponse() : Response.json([game()])),
      { primitives: () => Response.json([{ game_id: 2000, popularity_type: 3, value: 'many' }]) }
    )

    await expect(fetchAll(harness.source)).rejects.toThrow(
      'Invalid IGDB popularity primitives page'
    )
  })

  it('retries the primitives request on 429 with the same token', async () => {
    let primitiveAttempts = 0
    const harness = createHarness(
      (request) => (request.url === TOKEN_URL ? tokenResponse() : Response.json([game()])),
      {
        primitives: () => {
          primitiveAttempts += 1
          return primitiveAttempts === 1
            ? new Response('slow down', { status: 429 })
            : Response.json([{ game_id: 2000, popularity_type: 3, value: 3 }])
        },
      }
    )

    const { candidates } = await fetchAll(harness.source)

    expect(primitiveAttempts).toBe(2)
    expect(candidates[0]?.popularitySignals.playing).toBe(3)
    expect(tokenRequests(harness.requests)).toHaveLength(1)
    expect(
      primitivesRequests(harness.requests).map((request) =>
        new Headers(request.init.headers).get('Authorization')
      )
    ).toEqual(['Bearer app-access-token', 'Bearer app-access-token'])
  })

  it('fails when the token response is malformed', async () => {
    const harness = createHarness(() => Response.json({ token: 'not-an-access-token' }))

    await expect(fetchAll(harness.source)).rejects.toThrow('Invalid IGDB token response')
    expect(gamesRequests(harness.requests)).toHaveLength(0)
  })

  it('fails when a games page is malformed', async () => {
    const harness = createHarness((request) =>
      request.url === TOKEN_URL ? tokenResponse() : Response.json({ games: [] })
    )

    await expect(fetchAll(harness.source)).rejects.toThrow('Invalid IGDB games page')
  })
})

// #106: IGDB lists executable names and paths as alternative names; they are not aliases a
// player types.
describe('isSearchableAlternativeName', () => {
  it.each(['CS2', 'R6S', 'DBD', 'GTA Online', 'Half-Life 2: Episode 1', 'Mac.App Store', 'sh'])(
    'keeps %s',
    (name) => {
      expect(isSearchableAlternativeName(name)).toBe(true)
    }
  )

  it.each([
    'cs2.exe',
    'RainbowSix.exe',
    'DeadByDaylight.exe',
    'TslGame\\Binaries\\Win64\\ExecPubg.exe',
    'GAME.EXE',
    'Game.App',
    'installer.bin',
    'launch.sh',
    'Fate/Grand Order',
    'C:\\Games\\Foo',
    'bin/foo',
  ])('drops %s', (name) => {
    expect(isSearchableAlternativeName(name)).toBe(false)
  })
})
