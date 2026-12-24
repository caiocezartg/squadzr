import { describe, expect, it } from 'vitest'
import type { StoredSimilarGame } from '@domain/entities/game.entity'
import { createMockStoredSimilarGame } from '@test/mocks'
import { pickSimilarGames } from './similar-games'

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`

function game(n: number, openSquadCount = 0): StoredSimilarGame {
  return createMockStoredSimilarGame({
    id: id(n),
    name: `Game ${n}`,
    slug: `game-${n}`,
    coverUrl: `https://cdn.squadzr.test/${n}.jpg`,
    openSquadCount,
  })
}

const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1)

/** The slugs shown for a stored ranking, given the games the read still finds. */
function pickSlugs(stored: readonly number[], found: readonly StoredSimilarGame[]): string[] {
  return pickSimilarGames(stored.map(id), found).map(({ slug }) => slug)
}

describe('pickSimilarGames', () => {
  it('returns the name, slug and cover of each game', () => {
    expect(pickSimilarGames([id(2)], [game(2, 3)])).toEqual([
      { name: 'Game 2', slug: 'game-2', coverUrl: 'https://cdn.squadzr.test/2.jpg' },
    ])
  })

  it('keeps the stored order, whatever order the games are read in, and shows 5', () => {
    const found = upTo(8)
      .map((n) => game(n))
      .reverse()

    expect(pickSlugs(upTo(8), found)).toEqual(['game-1', 'game-2', 'game-3', 'game-4', 'game-5'])
  })

  it('puts the games with an Open Squad first, each group in the stored order', () => {
    const found = upTo(10).map((n) => game(n, n === 10 ? 9 : n === 6 ? 1 : 0))

    expect(pickSlugs(upTo(10), found)).toEqual(['game-6', 'game-10', 'game-1', 'game-2', 'game-3'])
  })

  it('leaves out a stored game the read does not find, and fills its place', () => {
    const found = [1, 3, 4, 5, 6, 7].map((n) => game(n))

    expect(pickSlugs(upTo(7), found)).toEqual(['game-1', 'game-3', 'game-4', 'game-5', 'game-6'])
  })

  it('shows none for an empty ranking', () => {
    expect(pickSlugs([], [])).toEqual([])
  })
})
