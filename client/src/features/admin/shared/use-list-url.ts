'use client'

import { useCallback } from 'react'
import { usePathname } from 'next/navigation'
import { useDebouncedUrlText } from '@/hooks/use-debounced-url-text'

type WriteUrlParams = (
  params: Readonly<Record<string, string>>,
  /** `push` adds a history entry, so Back returns to the state before; `replace` adds none. */
  mode: 'push' | 'replace'
) => void

/**
 * Writes search parameters over the ones the URL holds; an empty value drops its parameter. The write
 * goes through `window.history`, which the App Router follows in `useSearchParams` without a
 * navigation, so no server render runs and the previous results stay while the next ones are read.
 */
export function useUrlParamsWriter(): WriteUrlParams {
  const pathname = usePathname()

  return useCallback(
    (params, mode) => {
      const query = new URLSearchParams(window.location.search)
      for (const [name, value] of Object.entries(params)) {
        if (value) query.set(name, value)
        else query.delete(name)
      }
      const search = query.toString()
      const url = search ? `${pathname}?${search}` : pathname
      if (mode === 'push') window.history.pushState(null, '', url)
      else window.history.replaceState(null, '', url)
    },
    [pathname]
  )
}

/** The `page` parameter's value; the first page drops it. */
export function pageParam(page: number): string {
  return page > 1 ? String(page) : ''
}

/** The pages sit under the table, so the next page starts from the top. */
export function scrollToListTop(): void {
  document.documentElement.scrollTop = 0
}

/** A list's search field, which writes its trimmed term once typing pauses. */
export function useSearchDraft(search: string, commit: (term: string) => void) {
  return useDebouncedUrlText({
    urlText: search,
    inSync: useCallback((text: string) => text.trim() === search, [search]),
    commit: useCallback((text: string) => commit(text.trim()), [commit]),
  })
}
