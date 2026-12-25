import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  gameBySlugResponseSchema,
  gameResponseSchema,
  gamesResponseSchema,
  popularGamesResponseSchema,
} from '@squadzr/schemas'
import { gameDetails } from '@infrastructure/database/schema'
import { get, insertGame } from '@test/harness/rooms'
import { buildTestServer, type TestServer } from '@test/harness/test-server'

// #245: Game Search on the full catalog. An exact name or alias leaves the look-alikes out,
// Popularity weighs among the games found only by similarity, and a result carries its
// release year. Each case uses a few games whose `word_similarity` with the term is noted.

let server: TestServer

beforeEach(async () => {
  server = await buildTestServer()
})

afterEach(async () => {
  await server.close()
})

async function search(term: string): Promise<string[]> {
  const response = await get(server, `/api/games?search=${encodeURIComponent(term)}`)
  expect(response.statusCode, response.body).toBe(200)
  return gamesResponseSchema.parse(response.json()).games.map((game) => game.name)
}

describe('an exact name or alias', () => {
  it('leaves out the games found only by similarity and keeps those containing the term', async () => {
    await insertGame(server, { name: 'Fortnite', popularity: 9500 })
    await insertGame(server, { name: 'Fortnite Festival', popularity: 100 })
    // 0.67 and 0.56: similar enough, without "fortnite" in them.
    await insertGame(server, { name: 'Infinite Forest Idle' })
    await insertGame(server, { name: 'Elite Force' })

    expect(await search('Fortnite')).toEqual(['Fortnite', 'Fortnite Festival'])
  })

  it('does so for an alias', async () => {
    await insertGame(server, { name: 'Phasmophobia', aliases: ['phasmo'] })
    // 0.71 each.
    await insertGame(server, { name: 'Phasma' })
    await insertGame(server, { name: 'Phasmid' })

    expect(await search('phasmo')).toEqual(['Phasmophobia'])
  })

  it('does not count a partial name: the similar games stay', async () => {
    await insertGame(server, { name: 'Among Ass' })
    // 0.75: "among as" is only the start of "Among Ass".
    await insertGame(server, { name: 'Among Us', popularity: 6000 })

    expect(await search('among as')).toEqual(['Among Ass', 'Among Us'])
  })

  it('does not count a delisted game', async () => {
    await insertGame(server, { name: 'Phasma', listed: false })
    await insertGame(server, { name: 'Phasmid' })

    expect(await search('phasma')).toEqual(['Phasmid'])
  })
})

describe('the games found only by similarity', () => {
  it('lets a popular game pass a closer name with Popularity 0', async () => {
    // "fornite": Infinite Forest Idle 0.75, Elite Force 0.63, Fortnite 0.55.
    await insertGame(server, { name: 'Infinite Forest Idle' })
    await insertGame(server, { name: 'Elite Force' })
    await insertGame(server, { name: 'Fortnite', popularity: 9500 })

    expect(await search('fornite')).toEqual(['Fortnite', 'Infinite Forest Idle', 'Elite Force'])
  })

  it('gives a game of middling Popularity too little to pass a closer name', async () => {
    await insertGame(server, { name: 'Elite Force' })
    await insertGame(server, { name: 'Fortnite', popularity: 4000 })

    expect(await search('fornite')).toEqual(['Elite Force', 'Fortnite'])
  })

  it('stays after every text match, however popular', async () => {
    await insertGame(server, { name: 'Valorant', popularity: 10_000 })
    await insertGame(server, { name: 'Project Valorat' })

    expect(await search('valorat')).toEqual(['Project Valorat', 'Valorant'])
  })
})

async function insertReleasedGame(name: string, releaseDate: string | null) {
  const game = await insertGame(server, { name })
  await server.app.db.insert(gameDetails).values({
    gameId: game.id,
    releaseDate,
    developers: [],
    gameModes: [],
    perspectives: [],
    screenshots: [],
    similarIgdbIds: [],
  })
  return game
}

async function releaseYears(path: string): Promise<(number | undefined)[]> {
  const response = await get(server, path)
  expect(response.statusCode, response.body).toBe(200)
  return gamesResponseSchema
    .parse(response.json())
    .games.map((game) => game.releaseYear)
    .sort()
}

describe('the release year', () => {
  it.each(['/api/games?search=among%20us', '/api/games?search=amon', '/api/games'])(
    'comes with each dated game of %s',
    async (path) => {
      await insertReleasedGame('Among Us', '2018-06-15')
      await insertReleasedGame('Among Us', '2010-01-01')
      await insertReleasedGame('Among Us', null)
      await insertGame(server, { name: 'Among Us' })

      expect(await releaseYears(path)).toEqual([2010, 2018, undefined, undefined])
    }
  )

  it('is not added by the other game endpoints', async () => {
    const game = await insertReleasedGame('Among Us', '2018-06-15')

    const byId = gameResponseSchema.parse((await get(server, `/api/games/${game.id}`)).json())
    const bySlug = gameBySlugResponseSchema.parse(
      (await get(server, `/api/games/slug/${game.slug}`)).json()
    )
    const popular = popularGamesResponseSchema.parse(
      (await get(server, '/api/games/popular')).json()
    )

    expect(byId.game).not.toHaveProperty('releaseYear')
    expect(bySlug.game.game).not.toHaveProperty('releaseYear')
    expect(popular.games.map((entry) => entry.game)).toHaveLength(1)
    expect(popular.games[0]?.game).not.toHaveProperty('releaseYear')
  })
})
