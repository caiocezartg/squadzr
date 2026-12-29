import { describe, expect, it } from 'vitest'
import { ApiClientError, ApiContractError } from './api-contract'
import { describeError } from './safe-error'

const NAME = 'Planted Playername'

describe('describeError', () => {
  it('keeps the kind of failure and where it was thrown, never the text or fields of the error', () => {
    const error = Object.assign(new Error(`Hello ${NAME}`), { viewer: NAME })

    const line = describeError(error)

    expect(line).toMatch(/^Error: \(message withheld\)\n {4}at safe-error\.spec\.ts:\d+:\d+/)
    expect(line).not.toContain(NAME)
  })

  it('names a refused request by its status and code', () => {
    expect(describeError(new ApiClientError(`${NAME} left`, 409, 'ROOM_FULL'))).toMatch(
      /^ApiClientError: HTTP 409 ROOM_FULL\n/
    )
    expect(describeError(new ApiClientError('x', 500, NAME))).not.toContain(NAME)
  })

  it('names a broken response by its route, without the code of the Squad', () => {
    const line = describeError(new ApiContractError('GET', '/api/rooms/AB12CD', 200, []))

    expect(line).toMatch(
      /^ApiContractError: Invalid response for GET \/api\/rooms\/:id \(HTTP 200\)/
    )
    expect(line).not.toContain('AB12CD')
  })

  // The first line of a stack repeats the name and the message the error had when it was created.
  const FRAMES =
    '\n    at Object.get (file:///srv/app/api-DxBCVz1O.js:1:6490)\n    at /srv/app/run.mjs:2:7'

  it.each([
    ['an empty message', '', 'Error', 'Error'],
    ['a message that is part of the class name', 'e', 'TypeError', 'TypeError: e'],
    ['a name that is not an identifier', '', NAME, NAME],
    ['a name in front of a message', 'x', NAME, `${NAME}: x`],
    ['a message changed later', 'fetch failed', 'Error', `Error: ${NAME}`],
    ['a message changed later, in lines', 'x', 'Error', `Error: a\n    at ${NAME}\n${NAME}`],
    ['a line that copies a frame', `a\n    at ${NAME}`, 'Error', `Error: a\n    at ${NAME}`],
    [
      'a line that copies a frame and its place',
      `a\n    at ${NAME} (https://a.test/${NAME}.js:1:1)`,
      'Error',
      `Error: a\n    at ${NAME} (https://a.test/${NAME}.js:1:1)`,
    ],
  ])('keeps only the places of the stack with %s', (_case, message, name, header) => {
    const error = Object.assign(new Error(message), { name, stack: header + FRAMES })

    const [summary, ...frames] = describeError(error).split('\n')

    expect(summary).toMatch(/^(?:Type)?Error: (?:\(message withheld\)|fetch failed)$/)
    expect(frames).toEqual(['    at api-DxBCVz1O.js:1:6490', '    at run.mjs:2:7'])
  })

  it('reads the stack of Firefox and Safari, without the address of the page', () => {
    const error = Object.assign(new Error(NAME), {
      stack: [
        'get@https://squadzr.app/_next/static/chunks/api.js:1:20',
        '@https://squadzr.app/_next/static/chunks/run.js?v=1:3:4',
        'onclick@https://squadzr.app/squads/AB12CD:1:1',
        '[native code]',
      ].join('\n'),
    })

    expect(describeError(error)).toBe(
      'Error: (message withheld)\n    at api.js:1:20\n    at run.js:3:4'
    )
  })

  it('has no stack to show when no line is a frame', () => {
    const error = Object.assign(new Error('fetch failed'), { stack: `Error: ${NAME}\n    at run` })

    expect(describeError(error)).toBe('Error: fetch failed')
  })

  it.each([NAME, { name: NAME }, null, undefined])('says nothing about a thrown %j', (thrown) => {
    expect(describeError(thrown)).toBe('Error: (message withheld)')
  })
})
