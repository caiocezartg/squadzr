import { describe, expect, it } from 'vitest'
import { gameCs2, gameLol } from '@/test/fixtures'
import type { Game, PopularGame } from '@/types'
import { indexableGamePagePaths, isIndexableGame } from './indexable-games'

function entry(id: string, slug: string, isCanonicalForSlug?: boolean): PopularGame {
  return {
    game: { ...gameCs2, id, slug },
    openSquadCount: 0,
    topTags: [],
    ...(isCanonicalForSlug === undefined ? {} : { isCanonicalForSlug }),
  }
}

describe('indexableGamePagePaths', () => {
  it('gives one Game Page per game that owns it, in the popular order', () => {
    const games = [
      // Ranked first, but another game owns the slug.
      entry('00000000-0000-4000-8000-000000000007', 'league-of-legends', false),
      entry('00000000-0000-4000-8000-000000000001', 'valorant', true),
      entry('00000000-0000-4000-8000-000000000002', 'warioware-inc-dot-mega-microgame$', true),
      entry('00000000-0000-4000-8000-000000000003', 'counter-strike-2', true),
      entry('00000000-0000-4000-8000-000000000008', 'league-of-legends', true),
      // Its owner is outside the list.
      entry('00000000-0000-4000-8000-000000000009', 'apex-legends', false),
      entry('00000000-0000-4000-8000-000000000005', ' dota-2 ', true),
      entry('00000000-0000-4000-8000-000000000006', 'Dota-2', true),
    ]

    expect(indexableGamePagePaths(games)).toEqual([
      '/games/valorant',
      '/games/counter-strike-2',
      '/games/league-of-legends',
    ])
  })

  it('reads an older answer without the ownership mark slug by slug, one path per slug', () => {
    const games = [
      entry('00000000-0000-4000-8000-000000000001', 'valorant'),
      entry('00000000-0000-4000-8000-000000000004', 'valorant'),
      entry('00000000-0000-4000-8000-000000000002', 'warioware-inc-dot-mega-microgame$'),
    ]

    expect(indexableGamePagePaths(games)).toEqual(['/games/valorant'])
  })

  it('gives none for an empty list', () => {
    expect(indexableGamePagePaths([])).toEqual([])
  })
})

describe('isIndexableGame', () => {
  const popular: PopularGame[] = [{ game: gameLol, openSquadCount: 4, topTags: [] }]

  it('indexes the page of a game in the popular list, marked as the owner or unmarked', () => {
    expect(isIndexableGame(gameLol, popular)).toBe(true)
    expect(isIndexableGame(gameLol, [{ ...popular[0]!, isCanonicalForSlug: true }])).toBe(true)
  })

  it('does not index another game, even one that shares a popular slug', () => {
    // The slug lookup resolves a slug to one game; the page is indexable only when that game is popular.
    const sameSlugOtherGame: Game = { ...gameCs2, slug: gameLol.slug }

    expect(isIndexableGame(gameCs2, popular)).toBe(false)
    expect(isIndexableGame(sameSlugOtherGame, popular)).toBe(false)
  })

  it('does not index a game the list marks as not owning its slug, as the sitemap leaves it out', () => {
    expect(isIndexableGame(gameLol, [{ ...popular[0]!, isCanonicalForSlug: false }])).toBe(false)
  })

  it('indexes no page when the popular list could not be read', () => {
    expect(isIndexableGame(gameLol, null)).toBe(false)
  })
})
