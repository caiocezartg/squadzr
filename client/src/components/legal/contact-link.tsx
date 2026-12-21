import { Fragment, type ReactNode } from 'react'
import { LEGAL_CONTACT_EMAIL } from './legal'

/** Where a message puts the contact address, in the message files' plain (raw) text. */
export const EMAIL_TOKEN = '{email}'

/** A link inside a document's running text. */
export const LINK_CLASSES =
  'text-mint focus-visible:outline-mint underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-offset-2'

/** A message's text, with each `{email}` placeholder turned into a mail link to the contact address. */
export function withContactLink(text: string): ReactNode {
  const parts = text.split(EMAIL_TOKEN)
  if (parts.length === 1) return text

  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && (
        <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className={LINK_CLASSES}>
          {LEGAL_CONTACT_EMAIL}
        </a>
      )}
      {part}
    </Fragment>
  ))
}
