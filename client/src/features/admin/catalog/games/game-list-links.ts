'use client'

import { useSearchParams } from 'next/navigation'
import { adminGamesListHref, adminGamesListQuery } from './game-links'
import { adminGamesParamsOf } from './games-query'

/**
 * The Games list's current state as its query string, for the links that open a game from the list. It
 * is read from the URL the way the list reads it, so it names the page the list is showing.
 */
export function useGamesListQuery(): string {
  return adminGamesListQuery(adminGamesParamsOf(useSearchParams()))
}

export function useGamesListHref(): string {
  return adminGamesListHref(useSearchParams().get('from'))
}
