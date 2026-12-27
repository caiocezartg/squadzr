/**
 * Public interface of Discord Notices: the row of the Settings page, the Lobby's offer and the language
 * the notices are written in. The status, the activation and the return from Discord stay internal. The
 * layout starts the server read through the `server` entry.
 */
export { DiscordNoticesSection } from './components/notices-section'
export { DiscordNoticesOffer } from './components/notices-offer'
export { useNoticesOffer } from './use-notices-offer'
export { useKeepNoticesStatus } from './notices-status'
export { saveNoticesLocale } from './notices-locale'
export { useInstallReturn } from './use-install-return'
