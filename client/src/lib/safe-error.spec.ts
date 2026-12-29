import { describe, expect, it } from 'vitest'
import { ApiClientError, ApiContractError } from './api-contract'
import { describeError } from './safe-error'

const NAME = 'Planted Playername'

describe('describeError', () => {
  it('keeps the kind of failure and where it was thrown, never the text or fields of the error', () => {
    const error = Object.assign(new Error(`Hello ${NAME}`), { viewer: NAME })

    const line = describeError(error)

    expect(line).toMatch(/^Error: \(message withheld\)\n\s+at .*safe-error\.spec/)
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

  it('leaves the stack out when it cannot be told from the message', () => {
    const error = new Error('fetch failed')
    error.stack = `Error: ${NAME}\n    at run`

    expect(describeError(error)).toBe('Error: fetch failed')
  })

  it.each([NAME, { name: NAME }, null, undefined])('says nothing about a thrown %j', (thrown) => {
    expect(describeError(thrown)).toBe('Error: (message withheld)')
  })
})
