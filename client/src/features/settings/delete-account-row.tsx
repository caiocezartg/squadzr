'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import type { SessionDto } from '@squadzr/schemas'
import { Button } from '@/components/ds/button'
import { Dialog } from '@/components/ds/dialog'
import { SettingsRow } from '@/components/ds/settings-row'
import { DeleteAccountForm } from './delete-account-form'
import { useDeleteAccount } from './use-delete-account'

const ROW_ID = 'delete-account'

/** The way out of Squadzr. The Owner has none, so their row says why instead of offering it. */
export function DeleteAccountRow({ user }: { readonly user: SessionDto['user'] }) {
  const t = useTranslations('settings.deleteAccount')

  if (user.role === 'owner') {
    return <SettingsRow id={ROW_ID} name={t('title')} description={t('problems.owner')} />
  }

  return (
    <SettingsRow
      id={ROW_ID}
      name={t('title')}
      description={t('description')}
      control={<DeleteAccountDialog viewerId={user.id} />}
    />
  )
}

/** Asks for confirmation. It stays open while the account is being deleted and when that fails. */
function DeleteAccountDialog({ viewerId }: { readonly viewerId: string }) {
  const t = useTranslations('settings.deleteAccount')
  const { deleting, problem, clearProblem, confirmDeletion } = useDeleteAccount(viewerId)
  const [open, setOpen] = useState(false)

  const changeOpen = (next: boolean, details?: { cancel: () => void }) => {
    if (deleting) {
      details?.cancel()
      return
    }
    if (next) clearProblem()
    setOpen(next)
  }

  return (
    <Dialog
      title={t('title')}
      open={open}
      onOpenChange={changeOpen}
      closeDisabled={deleting}
      // The English title takes a second line at 360px in the full size.
      className="max-w-120 max-sm:[&_h2]:text-[34px]"
      trigger={
        <Button
          variant="danger"
          aria-labelledby={`${ROW_ID}-name`}
          aria-describedby={`${ROW_ID}-description`}
        >
          {t('open')}
        </Button>
      }
    >
      <DeleteAccountForm
        deleting={deleting}
        problem={problem}
        onConfirm={confirmDeletion}
        onCancel={() => changeOpen(false)}
      />
    </Dialog>
  )
}
