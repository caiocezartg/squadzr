'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'
import { Dialog } from '@/components/ds/dialog'
import { DiscordIcon } from '@/components/ui/icons'

interface CreateSignInPromptProps {
  readonly open: boolean
  /** Called when the exit transition has finished, so the caller can unmount the prompt. */
  readonly onOpenChangeComplete: (open: boolean) => void
  readonly onClose: () => void
  readonly onSignIn: () => void
}

/**
 * What a visitor sees in place of the create dialog: a request to sign in with Discord. It is built
 * from the design system's dialog, so it adds nothing to the shell's own code.
 */
export function CreateSignInPrompt({
  open,
  onOpenChangeComplete,
  onClose,
  onSignIn,
}: CreateSignInPromptProps) {
  const t = useTranslations()

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
      onOpenChangeComplete={onOpenChangeComplete}
      title={t('squads.authModal.title')}
      className="max-w-115"
    >
      <div className="flex flex-col gap-6 p-6">
        <p className="type-body text-text-3">{t('ds.shell.createSignIn')}</p>
        {/* Side by side, the secondary action keeps its own width and Discord takes the rest: two full-width
            buttons that never shrink would overflow the dialog. */}
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Button
            variant="discord"
            full
            icon={<DiscordIcon className="size-4" />}
            onClick={onSignIn}
            className="sm:flex-1"
          >
            {t('squads.authModal.continueWithDiscord')}
          </Button>
          <Button variant="secondary" full onClick={onClose} className="sm:w-auto">
            {t('squads.authModal.maybeLater')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
