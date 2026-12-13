import { describe, expect, it } from 'vitest'
import sitemap from './sitemap'

describe('sitemap', () => {
  it('lists the unprefixed public pages as absolute URLs on the production origin', () => {
    expect(sitemap()).toEqual([
      { url: 'https://squadzr.app' },
      { url: 'https://squadzr.app/privacy' },
      { url: 'https://squadzr.app/terms' },
    ])
  })

  it('never lists the Squad Board, Lobbies, admin routes or query URLs', () => {
    const urls = sitemap().map((entry) => entry.url)

    for (const url of urls) {
      expect(url).not.toContain('/squads')
      expect(url).not.toContain('/admin')
      expect(url).not.toContain('?')
    }
  })
})
