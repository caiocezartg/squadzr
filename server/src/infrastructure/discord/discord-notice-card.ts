import { z } from 'zod'
import {
  containsLink,
  discordInviteCode,
  parseSquadPreviewPath,
  squadPreviewImagePath,
  type Locale,
  type SquadPreviewKey,
} from '@squadzr/schemas'
import type { DiscordNotice } from '@domain/services/discord-notice-sender.interface'
import { DISCORD_NOTICE_WORDS, type DiscordNoticeWords } from './discord-notice-words'
import { discordPlainText } from './discord-plain-text'

const MINT = 0x00ffa2
const GREY = 0x5a5f6a

/** Discord's component types and style for a row of buttons that open a link. */
const ACTION_ROW = 1
const BUTTON = 2
const LINK_STYLE = 5

// Discord refuses a message whose embed title passes 256 characters or whose description passes 4096.
// These bounds keep every card well inside, with the words around the text.
const NAME_LIMIT = 200
const REASON_LIMIT = 1_000

/** An address Discord fetches a thumbnail from. It refuses the whole message for one it cannot read. */
const imageUrlSchema = z.url({ protocol: /^https?$/ }).max(2_048)
/** Anything but spaces and characters that draw nothing. */
const VISIBLE = /[^\p{C}\p{Z}]/u

interface LinkButton {
  readonly type: typeof BUTTON
  readonly style: typeof LINK_STYLE
  readonly label: string
  readonly url: string
}

interface Embed {
  readonly color: number
  readonly title: string
  readonly url?: string
  readonly description: string
  readonly image?: { readonly url: string }
  readonly thumbnail?: { readonly url: string }
}

/** The parts of a Discord message a card is made of. */
export interface DiscordCard {
  /** The sentence above the embed. */
  readonly content?: string
  readonly embeds: readonly [Embed]
  readonly components: readonly [
    { readonly type: typeof ACTION_ROW; readonly components: readonly LinkButton[] },
  ]
}

type NoticeOf<Type extends DiscordNotice['type']> = Extract<DiscordNotice, { type: Type }>
type SquadNotice = Exclude<DiscordNotice, NoticeOf<'notices_enabled'>>
type LiveSquadNotice = NoticeOf<'room_ready' | 'host_transferred'>
type ClosedSquadNotice = NoticeOf<'room_closed' | 'room_closed_by_admin'>

/** The card of a notice. `appUrl` is the origin the app is served from: every link and image starts there. */
export function discordNoticeCard(
  notice: DiscordNotice,
  locale: Locale,
  appUrl: string
): DiscordCard {
  const words = DISCORD_NOTICE_WORDS[locale]

  switch (notice.type) {
    case 'notices_enabled':
      return noticesEnabledCard(words, appUrl)
    case 'room_ready':
      return roomReadyCard(notice, words, appUrl)
    case 'host_transferred':
      return hostTransferredCard(notice, words, appUrl)
    case 'room_closed':
      return closedCard(notice, words.roomClosed.sentence, words.roomClosed.body, words, appUrl)
    case 'room_closed_by_admin': {
      const { sentence, reasonLabel } = words.roomClosedByAdmin
      const reason = discordPlainText(notice.reason, REASON_LIMIT)
      return closedCard(notice, sentence, `${reasonLabel} ${reason}`, words, appUrl)
    }
  }
}

function noticesEnabledCard(words: DiscordNoticeWords, appUrl: string): DiscordCard {
  const { title, body } = words.noticesEnabled
  return {
    embeds: [{ color: MINT, title, description: body }],
    components: buttonRow(linkButton(words.buttons.manageNotices, `${appUrl}/settings`)),
  }
}

function roomReadyCard(
  notice: NoticeOf<'room_ready'>,
  words: DiscordNoticeWords,
  appUrl: string
): DiscordCard {
  const { preview } = notice
  const game = discordPlainText(notice.gameName, NAME_LIMIT)
  const description = preview ? `${game} · ${words.players(preview.filled, preview.total)}` : game
  const invite = inviteUrl(notice.discordLink)
  const openSquad = linkButton(words.buttons.openSquad, squadUrl(notice, appUrl))

  return {
    content: words.roomReady.sentence,
    embeds: [liveSquadEmbed(notice, description, words, appUrl)],
    components:
      invite === null
        ? buttonRow(openSquad)
        : buttonRow(linkButton(words.buttons.joinCall, invite), openSquad),
  }
}

function hostTransferredCard(
  notice: NoticeOf<'host_transferred'>,
  words: DiscordNoticeWords,
  appUrl: string
): DiscordCard {
  const { sentence, body } = words.hostTransferred
  return {
    content: sentence,
    embeds: [liveSquadEmbed(notice, body, words, appUrl)],
    components: buttonRow(linkButton(words.buttons.openSquad, squadUrl(notice, appUrl))),
  }
}

/** A closed Squad no longer exists, so its card links to the others instead. */
function closedCard(
  notice: ClosedSquadNotice,
  sentence: string,
  body: string,
  words: DiscordNoticeWords,
  appUrl: string
): DiscordCard {
  const cover = imageUrlSchema.safeParse(notice.gameCoverUrl)
  return {
    content: sentence,
    embeds: [
      {
        color: GREY,
        title: squadTitle(notice, words),
        description: `${discordPlainText(notice.gameName, NAME_LIMIT)}\n${body}`,
        ...(cover.success && { thumbnail: { url: cover.data } }),
      },
    ],
    components: buttonRow(linkButton(words.buttons.otherSquads, `${appUrl}/squads`)),
  }
}

function liveSquadEmbed(
  notice: LiveSquadNotice,
  description: string,
  words: DiscordNoticeWords,
  appUrl: string
): Embed {
  const imagePath = previewImagePath(notice.preview)
  return {
    color: MINT,
    title: squadTitle(notice, words),
    url: squadUrl(notice, appUrl),
    description,
    ...(imagePath !== null && { image: { url: `${appUrl}${imagePath}` } }),
  }
}

/** A Squad name that contains a link, or shows nothing, gives its place to the game. */
function squadTitle({ squadName, gameName }: SquadNotice, words: DiscordNoticeWords): string {
  return containsLink(squadName) || !VISIBLE.test(squadName)
    ? words.squadOf(discordPlainText(gameName, NAME_LIMIT))
    : discordPlainText(squadName, NAME_LIMIT)
}

function squadUrl({ squadCode }: LiveSquadNotice, appUrl: string): string {
  return `${appUrl}/squads/${squadCode}`
}

/** The path of the Squad's image, or `null` when no image exists for these slots. */
function previewImagePath(preview: SquadPreviewKey | null): string | null {
  if (preview === null) return null
  const path = squadPreviewImagePath(preview)
  return parseSquadPreviewPath(path) === null ? null : path
}

/**
 * The invite rebuilt from its code alone: a link keeps whatever its author typed after the code, and none
 * of that may reach a message the bot signs.
 */
function inviteUrl(discordLink: string | null): string | null {
  const code = discordLink === null ? null : discordInviteCode(discordLink)
  return code === null ? null : `https://discord.gg/${code}`
}

function linkButton(label: string, url: string): LinkButton {
  return { type: BUTTON, style: LINK_STYLE, label, url }
}

function buttonRow(...buttons: LinkButton[]): DiscordCard['components'] {
  return [{ type: ACTION_ROW, components: buttons }]
}
