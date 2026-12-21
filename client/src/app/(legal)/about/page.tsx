import { AboutPage } from '@/components/about/about-page'
import { aboutMetadata } from '@/components/about/about-metadata'

export function generateMetadata() {
  return aboutMetadata()
}

/** The About page: public, in the language of its URL, with its content in the server HTML. */
export default function About() {
  return <AboutPage />
}
