import type { GameSquadSize } from '@squadzr/schemas'

const WORD_JOINER = '\u2060'

/** "3-4" with an en dash that never ends a line. */
export function squadSizeLabel(size: GameSquadSize): string {
  return size.replace('-', `${WORD_JOINER}–${WORD_JOINER}`)
}
