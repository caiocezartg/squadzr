export { AppError } from './base.error'
export {
  GameNotAvailableError,
  InvalidGameError,
  PlatformNotAvailableError,
} from './validation.error'
export { UnauthorizedError } from './unauthorized.error'
export { ForbiddenOriginError } from './forbidden-origin.error'
export { EdgeAuthRequiredError } from './edge-auth-required.error'
export { AdminRequiredError } from './admin-required.error'
export { RateLimitedError } from './rate-limited.error'
export { GameNotFoundError, RoomNotFoundError, UserNotFoundError } from './not-found.error'
export {
  DiscordInviteNotVoiceCallError,
  InvalidDiscordInviteError,
  RoomFullError,
  RoomReadyError,
  NotRoomMemberError,
  RoomNotReadyError,
  RoomCreateLimitReachedError,
  RoomJoinLimitReachedError,
} from './business-rule.error'
export {
  CannotChangeOwnRoleError,
  CannotChangeOwnerError,
  OwnerAlreadyExistsError,
  RoleChangeForbiddenError,
} from './role-change.error'
export { RoomNotOpenError } from './room-not-open.error'
export { AccountChangedError } from './account-changed.error'
export { OwnerCannotDeleteAccountError } from './owner-cannot-delete-account.error'
export {
  CatalogImportManualLimitError,
  CatalogImportRunningError,
  CatalogImportUnavailableError,
} from './catalog-import.error'
export { DiscordUnavailableError } from './discord-unavailable.error'
export { ChatMessageIdConflictError, ChatRateLimitedError } from './chat.error'
export {
  DiscordDmRefusedError,
  DiscordNoticesUnavailableError,
  InvalidDiscordCodeError,
} from './discord-notices.error'
