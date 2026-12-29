import { readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { maskPath } from './mask-path'

/** Every page of the app, as the path the browser shows, with `[param]` where a value goes. */
function pagePaths(): string[] {
  const root = path.resolve(__dirname, '../app')
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((file) => file.split(path.sep))
    .filter((parts) => parts.at(-1) === 'page.tsx')
    .map(
      (parts) =>
        `/${parts
          .slice(0, -1)
          .filter((part) => !part.startsWith('('))
          .join('/')}`
    )
}

describe('maskPath', () => {
  it('knows every page of the app and masks every value in one', () => {
    const pages = pagePaths()

    expect(pages).toContain('/squads/[code]')
    for (const page of pages) expect(maskPath(page)).toBe(page.replace(/\[\w+\]/g, ':id'))
  })

  it.each([
    ['/squads/AB12CD?join=XY34ZW#chat', '/squads/:id'],
    ['/api/rooms/AB12CD/messages', '/api/rooms/:id/messages'],
    ['/api/discord/invites/abc%2Fdef', '/api/discord/invites/:id'],
    ['/someone@example.com', '/:id'],
    ['/', '/'],
  ])('masks %s as %s', (address, masked) => {
    expect(maskPath(address)).toBe(masked)
  })
})
