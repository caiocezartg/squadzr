import { GAME_SCREENSHOT_LIMIT, YOUTUBE_VIDEO_ID_PATTERN } from '@squadzr/schemas'
import type { GameDetails, GameFacet, GameScreenshot } from '@domain/entities/game.entity'
import { igdbImageUrl } from '@infrastructure/igdb/igdb-images'
import type { IgdbGame } from '@infrastructure/igdb/igdb.schemas'

/** IGDB website types the catalog keeps. */
const WEBSITE_TYPE_OFFICIAL = 1
const WEBSITE_TYPE_STEAM = 13

/** The trimmed text, or null when IGDB sent none or only blanks. */
function presentText(value: string | null | undefined): string | null {
  return value?.trim() || null
}

/**
 * The UTC calendar date, `YYYY-MM-DD`, of a Unix timestamp in seconds. Only the
 * years 1 to 9999 are kept: the contract takes four-digit years and PostgreSQL
 * has no year 0.
 */
function toReleaseDate(seconds: number | null | undefined): string | null {
  if (typeof seconds !== 'number') return null

  const date = new Date(seconds * 1000)
  // NaN for an instant `Date` cannot represent, which fails both comparisons.
  const year = date.getUTCFullYear()
  return year >= 1 && year <= 9999 ? date.toISOString().slice(0, 10) : null
}

/** The names of the companies that developed the game, each once. */
function toDevelopers(companies: IgdbGame['involved_companies']): string[] {
  const names = (companies ?? [])
    .filter((involved) => involved.developer === true)
    .flatMap((involved) => presentText(involved.company?.name) ?? [])

  return [...new Set(names)]
}

/** Game modes and player perspectives that have both a slug and a name. */
function toFacets(entries: IgdbGame['game_modes']): GameFacet[] {
  return (entries ?? []).flatMap((entry) => {
    const slug = presentText(entry.slug)
    const name = presentText(entry.name)
    return slug && name ? [{ slug, name }] : []
  })
}

/** Screenshots first; artworks only fill what is left of the limit. */
function toScreenshots(game: IgdbGame): GameScreenshot[] {
  return [...(game.screenshots ?? []), ...(game.artworks ?? [])]
    .flatMap((image) => presentText(image.image_id) ?? [])
    .slice(0, GAME_SCREENSHOT_LIMIT)
    .map((imageId) => ({
      url: igdbImageUrl(imageId, 'screenshot_huge'),
      thumbUrl: igdbImageUrl(imageId, 'screenshot_med'),
    }))
}

/**
 * The first video named a trailer, else the first video. IGDB's `video_id` is a
 * YouTube id; a value of any other shape is not kept.
 */
function toTrailerVideoId(videos: IgdbGame['videos']): string | null {
  const chosen =
    videos?.find((video) => video.name?.toLowerCase().includes('trailer')) ?? videos?.[0]
  const videoId = chosen?.video_id

  return videoId && YOUTUBE_VIDEO_ID_PATTERN.test(videoId) ? videoId : null
}

/** The URL in its normalized form when it is a valid `https:` one. */
function toHttpsUrl(value: string | null | undefined): string | null {
  if (!value || !URL.canParse(value)) return null
  const url = new URL(value)
  return url.protocol === 'https:' ? url.href : null
}

/** The first `https:` link of one website type. */
function toLink(websites: IgdbGame['websites'], type: number): string | null {
  for (const website of websites ?? []) {
    const url = website.type === type ? toHttpsUrl(website.url) : null
    if (url) return url
  }
  return null
}

/**
 * The details of one IGDB game. Every one is optional: a missing or unusable
 * value leaves its field empty and never drops the game.
 */
export function toGameDetails(game: IgdbGame): GameDetails {
  return {
    summary: presentText(game.summary),
    releaseDate: toReleaseDate(game.first_release_date),
    developers: toDevelopers(game.involved_companies),
    gameModes: toFacets(game.game_modes),
    perspectives: toFacets(game.player_perspectives),
    screenshots: toScreenshots(game),
    trailerVideoId: toTrailerVideoId(game.videos),
    links: {
      officialSite: toLink(game.websites, WEBSITE_TYPE_OFFICIAL),
      steam: toLink(game.websites, WEBSITE_TYPE_STEAM),
    },
    similarIgdbIds: [...new Set(game.similar_games ?? [])],
  }
}
