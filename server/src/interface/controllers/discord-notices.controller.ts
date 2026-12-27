import type { FastifyReply, FastifyRequest } from 'fastify'
import type { DiscordNoticesLocaleInput, EnableDiscordNoticesInput } from '@squadzr/schemas'
import type { IDisableDiscordNoticesUseCase } from '@application/use-cases/discord-notices/disable-discord-notices.use-case'
import type { IEnableDiscordNoticesUseCase } from '@application/use-cases/discord-notices/enable-discord-notices.use-case'
import type { IGetDiscordNoticesStatusUseCase } from '@application/use-cases/discord-notices/get-discord-notices-status.use-case'
import type { IUpdateDiscordNoticesLocaleUseCase } from '@application/use-cases/discord-notices/update-discord-notices-locale.use-case'

export interface DiscordNoticesControllerDeps {
  readonly getDiscordNoticesStatusUseCase: IGetDiscordNoticesStatusUseCase
  readonly enableDiscordNoticesUseCase: IEnableDiscordNoticesUseCase
  readonly disableDiscordNoticesUseCase: IDisableDiscordNoticesUseCase
  readonly updateDiscordNoticesLocaleUseCase: IUpdateDiscordNoticesLocaleUseCase
}

export class DiscordNoticesController {
  constructor(private readonly deps: DiscordNoticesControllerDeps) {}

  async status(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await reply.send(
      await this.deps.getDiscordNoticesStatusUseCase.execute({ userId: request.userId })
    )
  }

  async enable(
    request: FastifyRequest<{ Body: EnableDiscordNoticesInput }>,
    reply: FastifyReply
  ): Promise<void> {
    const { locale, code } = request.body

    await reply.send(
      await this.deps.enableDiscordNoticesUseCase.execute({ userId: request.userId, locale, code })
    )
  }

  async disable(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await this.deps.disableDiscordNoticesUseCase.execute({ userId: request.userId })

    await reply.code(204).send()
  }

  async updateLocale(
    request: FastifyRequest<{ Body: DiscordNoticesLocaleInput }>,
    reply: FastifyReply
  ): Promise<void> {
    await this.deps.updateDiscordNoticesLocaleUseCase.execute({
      userId: request.userId,
      locale: request.body.locale,
    })

    await reply.code(204).send()
  }
}
