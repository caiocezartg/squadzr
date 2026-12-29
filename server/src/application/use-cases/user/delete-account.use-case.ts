import type { IAccountRepository, SquadReference } from '@domain/repositories/account.repository'
import {
  AccountChangedError,
  OwnerCannotDeleteAccountError,
  UserNotFoundError,
} from '@application/errors'

export interface DeleteAccountInput {
  /** The user of the session. */
  readonly userId: string
  /** The account the person saw when they confirmed. */
  readonly expectedUserId: string
}

export interface DeleteAccountOutput {
  readonly deletedSquads: readonly SquadReference[]
  readonly updatedSquads: readonly SquadReference[]
}

export interface IDeleteAccountUseCase {
  execute(input: DeleteAccountInput): Promise<DeleteAccountOutput>
}

export class DeleteAccountUseCase implements IDeleteAccountUseCase {
  constructor(private readonly accountRepository: IAccountRepository) {}

  async execute({ userId, expectedUserId }: DeleteAccountInput): Promise<DeleteAccountOutput> {
    if (userId !== expectedUserId) throw new AccountChangedError()

    const outcome = await this.accountRepository.delete(userId)

    switch (outcome.status) {
      case 'deleted':
        return { deletedSquads: outcome.deletedSquads, updatedSquads: outcome.updatedSquads }
      case 'owner':
        throw new OwnerCannotDeleteAccountError()
      case 'not_found':
        throw new UserNotFoundError(userId)
    }
  }
}
