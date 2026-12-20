import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import { publicPageMetadata } from '@/lib/site-metadata'
import { ABOUT_PATH } from './about'

/**
 * The About page's metadata in the language of its URL: its title, which already names the app and so
 * skips the root template, its description, a self canonical and the `hreflang` alternates. The link
 * preview keeps the default image and takes the page's own title and description.
 */
export async function aboutMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const t = await getTranslations('about.meta')

  return publicPageMetadata({
    path: ABOUT_PATH,
    locale,
    title: { absolute: t('title') },
    description: t('description'),
  })
}
