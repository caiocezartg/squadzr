import { describe, expect, it } from 'vitest'
import { toGameDetails } from './igdb-game-details'
import { igdbGameSchema } from './igdb.schemas'

// #230: the details of one IGDB game. Every payload goes through the page
// schema first, so these cases also pin that each detail field may be absent.

const IMAGES = 'https://images.igdb.com/igdb/image/upload'

const NO_DETAILS = {
  summary: null,
  releaseDate: null,
  developers: [],
  gameModes: [],
  perspectives: [],
  screenshots: [],
  trailerVideoId: null,
  links: { officialSite: null, steam: null },
  similarIgdbIds: [],
}

function details(fields: Record<string, unknown> = {}) {
  return toGameDetails(igdbGameSchema.parse({ id: 1, ...fields }))
}

function images(prefix: string, count: number) {
  return Array.from({ length: count }, (_, index) => ({ image_id: `${prefix}${index + 1}` }))
}

function imageIds(fields: Record<string, unknown>): string[] {
  return details(fields).screenshots.map((image) => image.url.split('/').at(-1) ?? '')
}

describe('toGameDetails', () => {
  it('maps a game as IGDB returns it', () => {
    expect(
      details({
        summary: 'Counter-Strike 2 is a free-to-play tactical shooter.',
        first_release_date: 1_695_772_800,
        involved_companies: [{ id: 247666, company: { id: 56, name: 'Valve' }, developer: true }],
        game_modes: [{ id: 2, name: 'Multiplayer', slug: 'multiplayer' }],
        player_perspectives: [{ id: 1, name: 'First person', slug: 'first-person' }],
        screenshots: [{ id: 1154091, image_id: 'scoqi3' }],
        artworks: [{ id: 213431, image_id: 'ar4kon' }],
        videos: [{ id: 98752, name: 'Gameplay Trailer', video_id: 's6BNHro0vSg' }],
        websites: [
          { id: 539099, url: 'https://www.counter-strike.net/cs2', type: 1 },
          { id: 888373, url: 'https://store.steampowered.com/app/730', type: 13 },
        ],
        similar_games: [248376, 106805],
      })
    ).toEqual({
      summary: 'Counter-Strike 2 is a free-to-play tactical shooter.',
      releaseDate: '2023-09-27',
      developers: ['Valve'],
      gameModes: [{ slug: 'multiplayer', name: 'Multiplayer' }],
      perspectives: [{ slug: 'first-person', name: 'First person' }],
      screenshots: [
        {
          url: `${IMAGES}/t_screenshot_huge/scoqi3.jpg`,
          thumbUrl: `${IMAGES}/t_screenshot_med/scoqi3.jpg`,
        },
        {
          url: `${IMAGES}/t_screenshot_huge/ar4kon.jpg`,
          thumbUrl: `${IMAGES}/t_screenshot_med/ar4kon.jpg`,
        },
      ],
      trailerVideoId: 's6BNHro0vSg',
      links: {
        officialSite: 'https://www.counter-strike.net/cs2',
        steam: 'https://store.steampowered.com/app/730',
      },
      similarIgdbIds: [248376, 106805],
    })
  })

  it('gives empty details to a game with none', () => {
    expect(details()).toEqual(NO_DETAILS)
  })

  it('treats null fields as absent', () => {
    expect(
      details({
        summary: null,
        first_release_date: null,
        involved_companies: null,
        game_modes: null,
        player_perspectives: null,
        screenshots: null,
        artworks: null,
        videos: null,
        websites: null,
        similar_games: null,
      })
    ).toEqual(NO_DETAILS)
  })

  it('skips incomplete entries instead of failing on them', () => {
    expect(
      details({
        involved_companies: [
          { developer: true },
          { developer: true, company: null },
          { developer: true, company: { name: null } },
          { developer: true, company: { name: '  ' } },
          { company: { name: 'No flag' } },
        ],
        game_modes: [{ slug: 'multiplayer' }, { name: 'Battle Royale' }],
        player_perspectives: [{ slug: ' ', name: null }],
        screenshots: [{}, { image_id: null }, { image_id: ' ' }],
        artworks: [{}],
        videos: [{}],
        websites: [{ type: 1 }, { url: 'https://example.com' }, { url: null, type: 13 }],
      })
    ).toEqual(NO_DETAILS)
  })

  it('trims the summary, keeps its line breaks and drops a blank one', () => {
    expect(details({ summary: '  First line.\n\nSecond line.\n  ' }).summary).toBe(
      'First line.\n\nSecond line.'
    )
    expect(details({ summary: ' \n\t ' }).summary).toBeNull()
  })

  it.each([
    ['the last second of a day', '2023-09-27T23:59:59Z', '2023-09-27'],
    ['the first second of a day', '2023-09-28T00:00:00Z', '2023-09-28'],
    ['a date before 1970', '1962-04-01T00:00:00Z', '1962-04-01'],
    ['the epoch itself', '1970-01-01T00:00:00Z', '1970-01-01'],
    ['the first instant of year 1', '0001-01-01T00:00:00Z', '0001-01-01'],
    ['the last second of year 9999', '9999-12-31T23:59:59Z', '9999-12-31'],
  ])('takes the UTC calendar date of %s', (_label, instant, expected) => {
    const seconds = Date.parse(instant) / 1000

    expect(details({ first_release_date: seconds }).releaseDate).toBe(expected)
  })

  it.each([
    ['is past what a Date can represent', Number.MAX_SAFE_INTEGER],
    ['is before what a Date can represent', Number.MIN_SAFE_INTEGER],
    ['came in milliseconds instead of seconds', Date.parse('2023-09-27T00:00:00Z')],
    ['falls in year 10000', Date.parse('9999-12-31T23:59:59Z') / 1000 + 1],
    ['falls in year 0', Date.parse('0001-01-01T00:00:00Z') / 1000 - 1],
    ['falls before year 0', Date.parse('-000100-06-15T00:00:00Z') / 1000],
  ])('drops only the release date of a timestamp that %s', (_label, seconds) => {
    expect(details({ first_release_date: seconds, summary: 'A game.' })).toEqual({
      ...NO_DETAILS,
      summary: 'A game.',
    })
  })

  it('lists each developer once and leaves the other companies out', () => {
    expect(
      details({
        involved_companies: [
          { developer: true, company: { name: ' Riot Games ' } },
          { developer: false, company: { name: 'Tencent Holdings' } },
          { developer: true, company: { name: 'Riot Games' } },
          { developer: true, company: { name: 'Virtuos' } },
        ],
      }).developers
    ).toEqual(['Riot Games', 'Virtuos'])
  })

  it('takes at most 8 images, screenshots first and artworks only to fill the rest', () => {
    expect(imageIds({ screenshots: images('sc', 3), artworks: images('ar', 9) })).toEqual([
      'sc1.jpg',
      'sc2.jpg',
      'sc3.jpg',
      'ar1.jpg',
      'ar2.jpg',
      'ar3.jpg',
      'ar4.jpg',
      'ar5.jpg',
    ])
    expect(imageIds({ screenshots: images('sc', 9), artworks: images('ar', 2) })).toEqual(
      images('sc', 8).map((image) => `${image.image_id}.jpg`)
    )
    expect(imageIds({ artworks: images('ar', 2) })).toEqual(['ar1.jpg', 'ar2.jpg'])
  })

  it('prefers the first video named a trailer, in any case', () => {
    expect(
      details({
        videos: [
          { name: 'Teaser', video_id: 'IzMnCv_lPxI' },
          { name: 'TRAILER', video_id: 'BGtROJeMPeE' },
          { name: 'Cinematic Trailer', video_id: 'vzHrjOMfHPY' },
        ],
      }).trailerVideoId
    ).toBe('BGtROJeMPeE')
  })

  it('falls back to the first video when none is named a trailer', () => {
    expect(
      details({
        videos: [{ video_id: 'IzMnCv_lPxI' }, { name: 'Gameplay', video_id: 'BGtROJeMPeE' }],
      }).trailerVideoId
    ).toBe('IzMnCv_lPxI')
  })

  it.each([
    ['too short', 'abc'],
    ['too long', 'abcdefghijkl'],
    ['a URL', 'https://youtu.be/s6BNHro0vSg'],
    ['a query string', 'abcdefg?a=1'],
    ['blank', ''],
  ])('keeps no trailer when the chosen video id is %s', (_label, videoId) => {
    expect(
      details({
        videos: [
          { name: 'Trailer', video_id: videoId },
          { name: 'Gameplay', video_id: 'BGtROJeMPeE' },
        ],
      }).trailerVideoId
    ).toBeNull()
  })

  it.each([
    ['an http: link', 'http://www.counter-strike.net'],
    ['a javascript: link', 'javascript:alert(1)'],
    ['a data: link', 'data:text/html,<script>alert(1)</script>'],
    ['a relative path', '/app/730'],
  ])('drops %s', (_label, url) => {
    expect(
      details({
        websites: [
          { url, type: 1 },
          { url, type: 13 },
        ],
      }).links
    ).toEqual({ officialSite: null, steam: null })
  })

  it('keeps the first https link of the official site and of Steam only', () => {
    expect(
      details({
        websites: [
          { url: 'https://en.wikipedia.org/wiki/Doom', type: 3 },
          { url: 'http://old.example.com', type: 1 },
          { url: 'https://example.com/doom', type: 1 },
          { url: 'https://example.com/second', type: 1 },
          { url: 'https://store.steampowered.com/app/2280', type: 13 },
          { url: 'https://store.steampowered.com/app/379720', type: 13 },
          { url: 'https://discord.gg/doom', type: 18 },
        ],
      }).links
    ).toEqual({
      officialSite: 'https://example.com/doom',
      steam: 'https://store.steampowered.com/app/2280',
    })
  })
})
