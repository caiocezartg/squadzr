import type { FastifyReply, FastifyRequest } from 'fastify'
import type { z } from 'zod'
import type {
  deleteAccountQuerySchema,
  listNotificationsQuerySchema,
  notificationIdParamSchema,
  playerProfileParamsSchema,
} from '@squadzr/schemas'
import type { IRoomBroadcaster } from '@domain/services/room-broadcaster.interface'
import type { UserConnections } from '@domain/services/user-connections.interface'
import type { IDeleteAccountUseCase } from '@application/use-cases/user/delete-account.use-case'
import type { IGetUserUseCase } from '@application/use-cases/user/get-user.use-case'
import type { IGetPlayerProfileUseCase } from '@application/use-cases/user/get-player-profile.use-case'
import type { IListNotificationsUseCase } from '@application/use-cases/notification/list-notifications.use-case'
import type { IMarkNotificationReadUseCase } from '@application/use-cases/notification/mark-notification-read.use-case'
import type { IMarkAllNotificationsReadUseCase } from '@application/use-cases/notification/mark-all-notifications-read.use-case'
import type { IDeleteNotificationUseCase } from '@application/use-cases/notification/delete-notification.use-case'
import { toPlayerProfileDto, toUserDto, toUserNotificationDto } from '@application/projections'

type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>
type NotificationIdParams = z.infer<typeof notificationIdParamSchema>
type PlayerProfileParams = z.infer<typeof playerProfileParamsSchema>

export interface UserControllerDeps {
  readonly getUserUseCase: IGetUserUseCase
  readonly getPlayerProfileUseCase: IGetPlayerProfileUseCase
  readonly listNotificationsUseCase: IListNotificationsUseCase
  readonly markNotificationReadUseCase: IMarkNotificationReadUseCase
  readonly markAllNotificationsReadUseCase: IMarkAllNotificationsReadUseCase
  readonly deleteNotificationUseCase: IDeleteNotificationUseCase
  readonly deleteAccountUseCase: IDeleteAccountUseCase
  readonly broadcaster: IRoomBroadcaster
  readonly connections: UserConnections
  /** The `Set-Cookie` values that clear the session cookie in the browser. */
  readonly expiredSessionCookies: () => Promise<string[]>
}

export class UserController {
  constructor(private readonly deps: UserControllerDeps) {}

  async me(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await this.deps.getUserUseCase.execute({ id: request.userId })

    await reply.send({ user: toUserDto(result.user) })
  }

  async deleteMe(
    request: FastifyRequest<{ Querystring: z.infer<typeof deleteAccountQuerySchema> }>,
    reply: FastifyReply
  ): Promise<void> {
    const { userId } = request
    const { deletedSquads, updatedSquads } = await this.deps.deleteAccountUseCase.execute({
      userId,
      expectedUserId: request.query.expectedUserId,
    })
    request.server.log.info(
      { userId, deletedSquads: deletedSquads.length, updatedSquads: updatedSquads.length },
      'Account deleted'
    )

    // After commit: the account is gone, so no failure below may turn the answer into an error.
    const { broadcaster, connections, expiredSessionCookies } = this.deps
    const attempt = async (step: string, run: () => void | Promise<void>): Promise<void> => {
      try {
        await run()
      } catch (error) {
        request.server.log.error({ err: error, userId, step }, 'Account deletion follow-up failed')
      }
    }

    for (const { roomId, roomCode } of deletedSquads) {
      await attempt('broadcast', () => broadcaster.broadcastRoomDeleted(roomId, roomCode))
    }
    for (const { roomId, roomCode } of updatedSquads) {
      await attempt('broadcast', () => broadcaster.broadcastRoomUpdated(roomId, roomCode))
    }
    await attempt('cookie', async () => {
      reply.header('set-cookie', await expiredSessionCookies())
    })

    // Closed only once the answer is out: a client must not learn from its socket first.
    await reply.send({ success: true })
    await attempt('sockets', () => connections.closeAll(userId))
  }

  async playerProfile(
    request: FastifyRequest<{ Params: PlayerProfileParams }>,
    reply: FastifyReply
  ): Promise<void> {
    const { user, stats } = await this.deps.getPlayerProfileUseCase.execute({
      id: request.params.id,
    })

    await reply.send({ profile: toPlayerProfileDto(user, stats) })
  }

  async listNotifications(
    request: FastifyRequest<{ Querystring: ListNotificationsQuery }>,
    reply: FastifyReply
  ): Promise<void> {
    const result = await this.deps.listNotificationsUseCase.execute({
      userId: request.userId,
      limit: request.query.limit,
    })

    await reply.send({
      notifications: result.notifications.map(({ notification, discordLink }) =>
        toUserNotificationDto(notification, discordLink)
      ),
    })
  }

  async markNotificationAsRead(
    request: FastifyRequest<{ Params: NotificationIdParams }>,
    reply: FastifyReply
  ): Promise<void> {
    const result = await this.deps.markNotificationReadUseCase.execute({
      id: request.params.id,
      userId: request.userId,
    })

    await reply.send({ success: result.success })
  }

  async markAllNotificationsAsRead(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const result = await this.deps.markAllNotificationsReadUseCase.execute({
      userId: request.userId,
    })

    await reply.send({ success: true, count: result.count })
  }

  async deleteNotification(
    request: FastifyRequest<{ Params: NotificationIdParams }>,
    reply: FastifyReply
  ): Promise<void> {
    const result = await this.deps.deleteNotificationUseCase.execute({
      id: request.params.id,
      userId: request.userId,
    })

    await reply.send({ success: result.success })
  }
}
