import type { IAccountRepository, SquadReference } from '@domain/repositories/account.repository'
import { OwnerCannotDeleteAccountError, UserNotFoundError } from '@application/errors'

export interface DeleteAccountInput {
  readonly userId: string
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

  async execute({ userId }: DeleteAccountInput): Promise<DeleteAccountOutput> {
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
