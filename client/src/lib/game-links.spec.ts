import { describe, expect, it } from 'vitest'
import { gameLol } from '@/test/fixtures'
import type { Game } from '@/types'
import { gameLink, ownsGamePage } from './game-links'

function entry(game: Partial<Game>, isCanonicalForSlug?: boolean) {
  return {
    game: { ...gameLol, ...game },
    ...(isCanonicalForSlug === undefined ? {} : { isCanonicalForSlug }),
  }
}

describe('ownsGamePage', () => {
  it('gives the page to a contract slug that the game owns, or that an older answer leaves unmarked', () => {
    expect(ownsGamePage(entry({ slug: 'league-of-legends' }, true))).toBe(true)
    expect(ownsGamePage(entry({ slug: 'league-of-legends' }))).toBe(true)
  })

  it('refuses it when another game owns the slug, or the slug is outside the contract', () => {
    expect(ownsGamePage(entry({ slug: 'league-of-legends' }, false))).toBe(false)
    for (const slug of ['warioware-inc-dot-mega-microgame$', ' lol ', 'LoL', 'lol?x=1', '']) {
      expect(ownsGamePage(entry({ slug }, true))).toBe(false)
    }
  })
})

describe('gameLink', () => {
  it('opens the Game Page in the language of the page the link is on', () => {
    expect(gameLink(entry({ slug: 'league-of-legends' }, true), 'en')).toEqual({
      kind: 'page',
      href: '/games/league-of-legends',
    })
    expect(gameLink(entry({ slug: 'league-of-legends' }), 'pt-BR')).toEqual({
      kind: 'page',
      href: '/pt-br/games/league-of-legends',
    })
  })

  it('searches the board by name for a game that does not own its page, never another game’s page', () => {
    const duplicate = entry({ slug: 'league-of-legends', name: 'League Duplicate' }, false)
    const wario = entry({ slug: 'warioware-inc-dot-mega-microgame$', name: 'WarioWare' }, true)

    expect(gameLink(duplicate, 'pt-BR')).toEqual({
      kind: 'squads',
      href: '/squads?search=League%20Duplicate',
    })
    expect(gameLink(wario, 'en')).toEqual({ kind: 'squads', href: '/squads?search=WarioWare' })
  })
})
