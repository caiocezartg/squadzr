import type { Database } from '@infrastructure/database/drizzle'
import type { Clock } from '@domain/services/clock.interface'
import type { IRoomBroadcaster } from '@domain/services/room-broadcaster.interface'
import type { UserConnections } from '@domain/services/user-connections.interface'
import { expiredSessionCookies, type Auth } from '@infrastructure/auth'
import { DrizzleAccountRepository } from '@infrastructure/repositories/drizzle-account.repository'
import { DrizzleUserRepository } from '@infrastructure/repositories/drizzle-user.repository'
import { DrizzleUserNotificationRepository } from '@infrastructure/repositories/drizzle-user-notification.repository'
import { DrizzleSquadRecordRepository } from '@infrastructure/repositories/drizzle-squad-record.repository'
import { DrizzleRoomRepository } from '@infrastructure/repositories/drizzle-room.repository'
import { DeleteAccountUseCase } from '@application/use-cases/user/delete-account.use-case'
import { GetPlayerProfileUseCase } from '@application/use-cases/user/get-player-profile.use-case'
import { GetUserUseCase } from '@application/use-cases/user/get-user.use-case'
import { ListNotificationsUseCase } from '@application/use-cases/notification/list-notifications.use-case'
import { MarkNotificationReadUseCase } from '@application/use-cases/notification/mark-notification-read.use-case'
import { MarkAllNotificationsReadUseCase } from '@application/use-cases/notification/mark-all-notifications-read.use-case'
import { DeleteNotificationUseCase } from '@application/use-cases/notification/delete-notification.use-case'
import { UserController } from '@interface/controllers/user.controller'

export interface UserControllerServices {
  readonly auth: Auth
  readonly broadcaster: IRoomBroadcaster
  readonly connections: UserConnections
}

export function createUserController(
  db: Database,
  clock: Clock,
  { auth, broadcaster, connections }: UserControllerServices
) {
  const userRepository = new DrizzleUserRepository(db)
  const userNotificationRepository = new DrizzleUserNotificationRepository(db, clock)
  const roomRepository = new DrizzleRoomRepository(db, clock)
  const squadRecordRepository = new DrizzleSquadRecordRepository(db)

  const getUserUseCase = new GetUserUseCase(userRepository)
  const getPlayerProfileUseCase = new GetPlayerProfileUseCase(userRepository, squadRecordRepository)
  const listNotificationsUseCase = new ListNotificationsUseCase(
    userNotificationRepository,
    roomRepository,
    clock
  )
  const markNotificationReadUseCase = new MarkNotificationReadUseCase(userNotificationRepository)
  const markAllNotificationsReadUseCase = new MarkAllNotificationsReadUseCase(
    userNotificationRepository
  )
  const deleteNotificationUseCase = new DeleteNotificationUseCase(userNotificationRepository)
  const deleteAccountUseCase = new DeleteAccountUseCase(new DrizzleAccountRepository(db, clock))

  return new UserController({
    getUserUseCase,
    getPlayerProfileUseCase,
    listNotificationsUseCase,
    markNotificationReadUseCase,
    markAllNotificationsReadUseCase,
    deleteNotificationUseCase,
    deleteAccountUseCase,
    broadcaster,
    connections,
    expiredSessionCookies: () => expiredSessionCookies(auth),
  })
}
