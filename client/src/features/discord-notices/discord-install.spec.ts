import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDocument } from '@/lib/load-document'
import { openDiscordInstall, takeInstallReturn } from './discord-install'

vi.mock('@/lib/load-document', () => ({ loadDocument: vi.fn() }))

const INSTALL_URL =
  'https://discord.com/oauth2/authorize?client_id=1&integration_type=1&redirect_uri=https%3A%2F%2Fsquadzr.test%2Fsettings'

function leaveToDiscord(): string {
  expect(openDiscordInstall(INSTALL_URL)).toBe(true)
  const href = vi.mocked(loadDocument).mock.lastCall?.[0] ?? ''
  return new URL(href).searchParams.get('state') ?? ''
}

function arriveAt(url: string): void {
  window.history.replaceState(null, '', url)
}

beforeEach(() => {
  window.sessionStorage.clear()
  arriveAt('/settings')
})

afterEach(() => {
  vi.mocked(loadDocument).mockClear()
  vi.unstubAllGlobals()
})

describe('openDiscordInstall', () => {
  it('opens the install URL with a new state each time, keeping its other parameters', () => {
    const first = leaveToDiscord()
    const second = leaveToDiscord()

    expect(first).toMatch(/^.{16,}$/)
    expect(second).not.toBe(first)
    const opened = new URL(vi.mocked(loadDocument).mock.lastCall?.[0] ?? '')
    expect(opened.origin + opened.pathname).toBe('https://discord.com/oauth2/authorize')
    expect(opened.searchParams.get('integration_type')).toBe('1')
    expect(opened.searchParams.get('redirect_uri')).toBe('https://squadzr.test/settings')
  })

  it('stays on the page when the browser cannot keep the state, since the return would be refused', () => {
    vi.stubGlobal('sessionStorage', {
      setItem: () => {
        throw new DOMException('Blocked', 'SecurityError')
      },
    })

    expect(openDiscordInstall(INSTALL_URL)).toBe(false)
    expect(loadDocument).not.toHaveBeenCalled()
  })
})

describe('takeInstallReturn', () => {
  it('hands the code over once, and takes it out of the URL at once', () => {
    const state = leaveToDiscord()
    arriveAt(`/settings?code=abc&state=${state}&iss=https%3A%2F%2Fdiscord.com`)

    expect(takeInstallReturn()).toEqual({ kind: 'installed', code: 'abc' })
    expect(window.location.pathname + window.location.search).toBe('/settings')
    expect(takeInstallReturn()).toBeNull()
  })

  it('refuses the same link a second time: its state was spent', () => {
    const state = leaveToDiscord()
    arriveAt(`/settings?code=abc&state=${state}`)
    takeInstallReturn()

    arriveAt(`/settings?code=abc&state=${state}`)
    expect(takeInstallReturn()).toEqual({ kind: 'ignored' })
    expect(window.location.search).toBe('')
  })

  it.each([
    ['a link from someone else', '?code=abc&state=other'],
    ['a link with no state', '?code=abc'],
    ['a cancel from someone else', '?error=access_denied&state=other'],
  ])('ignores %s and still cleans the URL', (_, search) => {
    leaveToDiscord()
    arriveAt(`/settings${search}`)

    expect(takeInstallReturn()).toEqual({ kind: 'ignored' })
    expect(window.location.search).toBe('')
  })

  it('ignores a pasted link in a browser that never left for Discord', () => {
    arriveAt('/settings?code=abc&state=')

    expect(takeInstallReturn()).toEqual({ kind: 'ignored' })
  })

  it('says the bot was not added when the person cancels', () => {
    const state = leaveToDiscord()
    arriveAt(`/settings?error=access_denied&error_description=No&state=${state}&iss=x`)

    expect(takeInstallReturn()).toEqual({ kind: 'not_added' })
    expect(window.location.search).toBe('')
  })

  it('leaves a URL with nothing from Discord alone, and keeps parameters that are not its own', () => {
    arriveAt('/settings?player=user-2')
    expect(takeInstallReturn()).toBeNull()
    expect(window.location.search).toBe('?player=user-2')

    arriveAt('/settings?player=user-2&code=abc&state=x')
    takeInstallReturn()
    expect(window.location.search).toBe('?player=user-2')
  })

  it('keeps the history state the router stored on the entry', () => {
    window.history.replaceState({ __NA: true }, '', '/settings?code=abc&state=x')

    takeInstallReturn()

    expect(window.history.state).toEqual({ __NA: true })
  })
})
