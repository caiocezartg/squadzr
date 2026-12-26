import { useTranslations } from 'next-intl'
import { CreateIcon, SquadsIcon } from '@/components/icons/squad-icons'
import { Button } from '@/components/ds/button'
import { NoticeScreen } from '@/components/ds/notice-screen'
import { SquadCodeMark } from './squad-code-mark'

interface SquadNotFoundProps {
  code: string
}

export function SquadNotFound({ code }: SquadNotFoundProps) {
  const t = useTranslations()

  return (
    <NoticeScreen
      mark={<SquadCodeMark code={code} />}
      title={t('squadNotFound.title')}
      description={t('squadNotFound.description')}
      // The shell's top bar is 3.5rem below 1024px; from there up the page has no bar above it.
      className="min-h-[calc(100dvh-3.5rem)] lg:min-h-dvh"
    >
      <Button href="/squads" full icon={<SquadsIcon />} className="sm:w-auto">
        {t('squadNotFound.exploreSquads')}
      </Button>
      <Button
        href="/squads?create=1"
        variant="secondary"
        full
        icon={<CreateIcon />}
        className="sm:w-auto"
      >
        {t('squadNotFound.createSquad')}
      </Button>
    </NoticeScreen>
  )
}
