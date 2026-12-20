import { describe, expect, it } from 'vitest'
import { gameCs2, gameLol } from '@/test/fixtures'
import type { Game, PopularGame } from '@/types'
import { indexableGamePagePaths, isIndexableGame } from './indexable-games'

function entry(id: string, slug: string): PopularGame {
  return { game: { ...gameCs2, id, slug }, openSquadCount: 0, topTags: [] }
}

describe('indexableGamePagePaths', () => {
  it('gives one Game Page per contract slug, in the popular order', () => {
    const games = [
      entry('00000000-0000-4000-8000-000000000001', 'valorant'),
      entry('00000000-0000-4000-8000-000000000002', 'warioware-inc-dot-mega-microgame$'),
      entry('00000000-0000-4000-8000-000000000003', 'counter-strike-2'),
      entry('00000000-0000-4000-8000-000000000004', 'valorant'),
      entry('00000000-0000-4000-8000-000000000005', ' dota-2 '),
      entry('00000000-0000-4000-8000-000000000006', 'Dota-2'),
    ]

    expect(indexableGamePagePaths(games)).toEqual(['/games/valorant', '/games/counter-strike-2'])
  })

  it('gives none for an empty list', () => {
    expect(indexableGamePagePaths([])).toEqual([])
  })
})

describe('isIndexableGame', () => {
  const popular = [{ game: gameLol, openSquadCount: 4, topTags: [] }]

  it('indexes the page of a game in the popular list', () => {
    expect(isIndexableGame(gameLol, popular)).toBe(true)
  })

  it('does not index another game, even one that shares a popular slug', () => {
    // The slug lookup resolves a slug to one game; the page is indexable only when that game is popular.
    const sameSlugOtherGame: Game = { ...gameCs2, slug: gameLol.slug }

    expect(isIndexableGame(gameCs2, popular)).toBe(false)
    expect(isIndexableGame(sameSlugOtherGame, popular)).toBe(false)
  })

  it('indexes no page when the popular list could not be read', () => {
    expect(isIndexableGame(gameLol, null)).toBe(false)
  })
})
