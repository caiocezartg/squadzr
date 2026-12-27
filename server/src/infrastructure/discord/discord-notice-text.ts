import { containsLink, discordInviteCode, type Locale } from '@squadzr/schemas'
import type { DiscordNotice } from '@domain/services/discord-notice-sender.interface'

type SquadNotice = Exclude<DiscordNotice, { type: 'notices_enabled' }>

/** The words of one language. Every argument is already safe to put in a Discord message. */
interface NoticeWords {
  readonly noticesEnabled: string
  squad(name: string, game: string): string
  unnamedSquad(game: string): string
  roomReady(squad: string): string
  joinCall(inviteUrl: string): string
  hostTransferred(squad: string, squadUrl: string): string
  roomClosed(squad: string): string
  roomClosedByAdmin(squad: string, reason: string): string
}

const WORDS: Record<Locale, NoticeWords> = {
  en: {
    noticesEnabled:
      'Squadzr notices are on. You will get a message here when your squad completes, when it is closed, or when you become its owner.',
    squad: (name, game) => `squad **${name}** (${game})`,
    unnamedSquad: (game) => `${game} squad`,
    roomReady: (squad) => `Your ${squad} is complete!`,
    joinCall: (inviteUrl) => `Join the call: ${inviteUrl}`,
    hostTransferred: (squad, squadUrl) => `You are the new owner of the ${squad}: ${squadUrl}`,
    roomClosed: (squad) =>
      `Your ${squad} was closed: the owner left and nobody who stayed could take over.`,
    roomClosedByAdmin: (squad, reason) =>
      `Your ${squad} was closed by Squadzr moderation. Reason: ${reason}`,
  },
  'pt-BR': {
    noticesEnabled:
      'Os avisos do Squadzr estão ligados. Você vai receber uma mensagem aqui quando seu squad completar, quando ele for fechado ou quando você virar o dono dele.',
    squad: (name, game) => `squad **${name}** (${game})`,
    unnamedSquad: (game) => `squad de ${game}`,
    roomReady: (squad) => `Seu ${squad} completou!`,
    joinCall: (inviteUrl) => `Entre na call: ${inviteUrl}`,
    hostTransferred: (squad, squadUrl) => `Você é o novo dono do ${squad}: ${squadUrl}`,
    roomClosed: (squad) =>
      `Seu ${squad} foi fechado: o dono saiu e ninguém que ficou podia assumir.`,
    roomClosedByAdmin: (squad, reason) =>
      `Seu ${squad} foi fechado pela moderação do Squadzr. Motivo: ${reason}`,
  },
}

const LINE_BREAKS = /[\r\n\v\f\u0085\u2028\u2029]+/g
/** What Discord reads as formatting, a mention, a link or a timestamp. */
const DISCORD_SYNTAX = /[\\*_~`|>#\-[\]()<:@]/g

/** User text as one plain line: Discord shows it as it was typed and formats none of it. */
function plain(text: string): string {
  return text.replace(LINE_BREAKS, ' ').trim().replace(DISCORD_SYNTAX, '\\$&')
}

/**
 * The invite rebuilt from its code alone: a link keeps whatever its author typed after the code, and none
 * of that may reach a message the bot signs.
 */
function inviteUrl(discordLink: string | null): string | null {
  const code = discordLink === null ? null : discordInviteCode(discordLink)
  return code === null ? null : `https://discord.gg/${code}`
}

/** A Squad name that contains a link is left out, so the bot never carries it. */
function describeSquad({ squadName, gameName }: SquadNotice, words: NoticeWords): string {
  const game = plain(gameName)
  return containsLink(squadName) ? words.unnamedSquad(game) : words.squad(plain(squadName), game)
}

/** The Discord message of a notice. `appUrl` is the origin the app is served from. */
export function discordNoticeText(notice: DiscordNotice, locale: Locale, appUrl: string): string {
  const words = WORDS[locale]
  if (notice.type === 'notices_enabled') return words.noticesEnabled

  const squad = describeSquad(notice, words)
  switch (notice.type) {
    case 'room_ready': {
      const invite = inviteUrl(notice.discordLink)
      const ready = words.roomReady(squad)
      return invite === null ? ready : `${ready} ${words.joinCall(invite)}`
    }
    case 'host_transferred':
      return words.hostTransferred(squad, `${appUrl}/squads/${notice.squadCode}`)
    case 'room_closed':
      return words.roomClosed(squad)
    case 'room_closed_by_admin':
      return words.roomClosedByAdmin(squad, plain(notice.reason))
  }
}
