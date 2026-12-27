const LINE_BREAKS = /[\r\n\v\f\u0085\u2028\u2029]+/g
/** What Discord reads as formatting, a mention, a link or a timestamp. */
const DISCORD_SYNTAX = /[\\*_~`|>#\-[\]()<:@]/g
const ELLIPSIS = '…'

const escape = (text: string) => text.replace(DISCORD_SYNTAX, '\\$&')

/**
 * Someone's text as one plain line: Discord shows it as it was typed and formats none of it. The result,
 * escapes included, has at most `maxLength` characters; a longer text ends in an ellipsis.
 */
export function discordPlainText(text: string, maxLength: number): string {
  const line = text.replace(LINE_BREAKS, ' ').trim()
  const escaped = escape(line)
  if (escaped.length <= maxLength) return escaped

  // Whole characters only: neither an escape nor an emoji is cut in half.
  let shortened = ''
  for (const character of line) {
    const next = shortened + escape(character)
    if (next.length > maxLength - ELLIPSIS.length) break
    shortened = next
  }
  return shortened + ELLIPSIS
}
