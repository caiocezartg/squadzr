/**
 * Public interface of Discord Notices: the section of the Settings page, the Lobby's offer and the
 * language the notices are written in. The status, the activation and the return from Discord stay
 * internal.
 */
export { DiscordNoticesSection } from './components/notices-section'
export { DiscordNoticesOffer } from './components/notices-offer'
export { saveNoticesLocale } from './notices-locale'
export { useInstallReturn } from './use-install-return'
