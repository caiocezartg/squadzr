import { useId } from 'react'
import { useTranslations } from 'next-intl'
import { PLATFORMS, type Platform, type RoomLanguage } from '@squadzr/schemas'
import { ChoiceChips } from './choice-chips'
import { PlatformIcon } from './platform-icon'
import { Segmented } from './segmented'

interface PlatformLanguageOptionsProps {
  readonly platform: Platform | 'all'
  readonly language: RoomLanguage | 'all'
  readonly onPlatformChange: (platform: Platform | 'all') => void
  readonly onLanguageChange: (language: RoomLanguage | 'all') => void
}

/** The Squad language and platform of a list's filters; every change applies at once. */
export function PlatformLanguageOptions({
  platform,
  language,
  onPlatformChange,
  onLanguageChange,
}: PlatformLanguageOptionsProps) {
  const t = useTranslations('ds.board')
  const tPlatforms = useTranslations('platforms')
  const platformLabelId = useId()

  return (
    <div className="flex flex-col gap-5.5">
      <fieldset className="m-0 border-0 p-0">
        <legend className="type-label text-muted mb-2.5 p-0">{t('language')}</legend>
        <Segmented
          label={t('language')}
          fluid
          value={language}
          onChange={onLanguageChange}
          options={[
            { value: 'all', label: t('languageAll') },
            { value: 'pt-br', label: 'PT-BR' },
            { value: 'en', label: 'EN-US' },
          ]}
        />
      </fieldset>

      <div>
        <span id={platformLabelId} className="type-label text-muted mb-2.5 block">
          {t('platform')}
        </span>
        <ChoiceChips
          labelledBy={platformLabelId}
          options={[
            { value: 'all', label: t('platformAll') },
            ...PLATFORMS.map((value) => ({
              value,
              label: tPlatforms(value),
              icon: <PlatformIcon platform={value} className="size-3" />,
            })),
          ]}
          value={platform}
          onChange={onPlatformChange}
        />
      </div>
    </div>
  )
}
