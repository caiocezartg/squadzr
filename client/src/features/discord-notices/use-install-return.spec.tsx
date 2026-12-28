import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useInstallReturn } from './use-install-return'

const ROUTER_STATE = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: 'settings' } }
const writeHistory = window.history.replaceState.bind(window.history)

/** The address the router believes the page has. Its next refresh writes it back. */
let routerUrl = ''

/**
 * `replaceState` as Next's App Router patches it (`app-router.js`), and vinext after it: a write that
 * carries the router's own state is taken for the router's, and any other gets that state copied onto it.
 */
function listenAsTheAppRouter() {
  window.history.replaceState = (data: Record<string, unknown> | null, unused, url) => {
    if (data?.__NA) return writeHistory(data, unused, url)
    routerUrl = String(url)
    writeHistory({ ...data, ...window.history.state }, unused, url)
  }
}

beforeEach(() => {
  window.sessionStorage.clear()
  routerUrl = '/settings?code=abc&state=theirs'
  writeHistory(ROUTER_STATE, '', routerUrl)
})

afterEach(() => {
  window.history.replaceState = writeHistory
  writeHistory(null, '', '/')
})

describe('useInstallReturn', () => {
  it('tells the router the clean address, and keeps the state on the history entry', () => {
    listenAsTheAppRouter()

    renderHook(() => useInstallReturn())

    expect(window.location.pathname + window.location.search).toBe('/settings')
    expect(routerUrl).toBe('/settings')
    expect(window.history.state).toEqual(ROUTER_STATE)
  })
})
