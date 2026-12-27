import { describe, expect, it } from 'vitest'
import { discordPlainText } from './discord-plain-text'

describe('discordPlainText', () => {
  it('escapes every character Discord formats', () => {
    expect(discordPlainText('\\ * _ ~ ` | > # - [ ] ( ) < : @', 100)).toBe(
      '\\\\ \\* \\_ \\~ \\` \\| \\> \\# \\- \\[ \\] \\( \\) \\< \\: \\@'
    )
  })

  it('turns line breaks into spaces', () => {
    expect(discordPlainText(' a\r\nb\u2028c\n', 100)).toBe('a b c')
  })

  it('keeps a text that fits exactly', () => {
    expect(discordPlainText('a*b', 4)).toBe('a\\*b')
  })

  it.each([
    ['an escape', 'aa**', 5, 'aa\\*…'],
    ['an escape that no longer fits', 'aaa**', 5, 'aaa…'],
    ['an emoji', 'aa🎮🎮', 5, 'aa🎮…'],
  ])('shortens without cutting %s in half', (_label, text, maxLength, expected) => {
    const shortened = discordPlainText(text, maxLength)

    expect(shortened).toBe(expected)
    expect(shortened.length).toBeLessThanOrEqual(maxLength)
  })
})
