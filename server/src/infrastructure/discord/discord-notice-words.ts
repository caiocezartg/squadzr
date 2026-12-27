import type { Locale } from '@squadzr/schemas'

/** The words of a card, in one language. A `sentence` carries no user text: a phone shows it on its own. */
export interface DiscordNoticeWords {
  readonly noticesEnabled: { readonly title: string; readonly body: string }
  readonly roomReady: { readonly sentence: string }
  readonly hostTransferred: { readonly sentence: string; readonly body: string }
  readonly roomClosed: { readonly sentence: string; readonly body: string }
  readonly roomClosedByAdmin: { readonly sentence: string; readonly reasonLabel: string }
  readonly buttons: {
    readonly manageNotices: string
    readonly joinCall: string
    readonly openSquad: string
    readonly otherSquads: string
  }
  /** The title of a Squad whose name cannot be shown. */
  squadOf(game: string): string
  players(filled: number, total: number): string
}

export const DISCORD_NOTICE_WORDS: Record<Locale, DiscordNoticeWords> = {
  en: {
    noticesEnabled: {
      title: 'Notices are on',
      body: "I'll message you here when your squad completes, is closed or becomes yours.",
    },
    roomReady: { sentence: '**Your squad is complete!** Time to join the call.' },
    hostTransferred: {
      sentence: '**You are the new owner of the squad.**',
      body: 'The previous owner left because another squad of theirs filled. The squad is yours now.',
    },
    roomClosed: {
      sentence: '**Your squad was closed.**',
      body: 'The owner left and nobody who stayed could take over.',
    },
    roomClosedByAdmin: {
      sentence: '**Your squad was closed by moderation.**',
      reasonLabel: '**Reason:**',
    },
    buttons: {
      manageNotices: 'Manage notices',
      joinCall: 'Join the call',
      openSquad: 'Open the squad',
      otherSquads: 'See other squads',
    },
    squadOf: (game) => `${game} squad`,
    players: (filled, total) => `${filled} of ${total} players`,
  },
  'pt-BR': {
    noticesEnabled: {
      title: 'Avisos ligados',
      body: 'Eu te chamo aqui quando seu squad completar, for fechado ou passar a ser seu.',
    },
    roomReady: { sentence: '**Seu squad completou!** Hora de entrar na call.' },
    hostTransferred: {
      sentence: '**Você é o novo dono do squad.**',
      body: 'O dono anterior saiu porque outro squad dele completou. Agora o squad é seu.',
    },
    roomClosed: {
      sentence: '**Seu squad foi fechado.**',
      body: 'O dono saiu e ninguém que ficou podia assumir.',
    },
    roomClosedByAdmin: {
      sentence: '**Seu squad foi fechado pela moderação.**',
      reasonLabel: '**Motivo:**',
    },
    buttons: {
      manageNotices: 'Gerenciar avisos',
      joinCall: 'Entrar na call',
      openSquad: 'Abrir o squad',
      otherSquads: 'Ver outros squads',
    },
    squadOf: (game) => `Squad de ${game}`,
    players: (filled, total) => `${filled} de ${total} jogadores`,
  },
}
