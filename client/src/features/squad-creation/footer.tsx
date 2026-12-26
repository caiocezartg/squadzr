import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  SpinnerIcon,
} from '@/components/icons/sign-icons'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ds/button'

interface CreateSquadFooterProps {
  first: boolean
  last: boolean
  /** Whether "Continue" is allowed: step 1 needs a game. */
  canContinue: boolean
  creating: boolean
  onCancel: () => void
  onBack: () => void
}

/** The wizard's actions, pinned to the bottom of the dialog. "Continue" submits the form. */
export function CreateSquadFooter({
  first,
  last,
  canContinue,
  creating,
  onCancel,
  onBack,
}: CreateSquadFooterProps) {
  const t = useTranslations()

  return (
    <div className="bg-panel sticky bottom-0 mt-auto flex items-center justify-between gap-3 px-6 py-4">
      {first ? (
        <Button variant="ghost" onClick={onCancel}>
          {t('ds.createSquad.cancel')}
        </Button>
      ) : (
        <Button variant="ghost" icon={<ArrowLeftIcon aria-hidden />} onClick={onBack}>
          {t('ds.createSquad.back')}
        </Button>
      )}
      {last ? (
        <Button
          type="submit"
          size="lg"
          disabled={creating}
          icon={
            creating ? (
              <SpinnerIcon aria-hidden className="animate-spin" />
            ) : (
              <CheckIcon aria-hidden />
            )
          }
          iconPosition="end"
        >
          {creating ? t('ds.createSquad.creating') : t('ds.createSquad.submit')}
        </Button>
      ) : (
        <Button
          type="submit"
          size="lg"
          disabled={!canContinue}
          icon={<ArrowRightIcon aria-hidden />}
          iconPosition="end"
        >
          {t('ds.createSquad.continue')}
        </Button>
      )}
    </div>
  )
}
