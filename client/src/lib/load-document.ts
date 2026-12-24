/**
 * Loads `href` as a new document instead of a client navigation. Moving between the languages of a
 * public page needs it: the root layout, which holds `<html lang>` and the messages, renders again.
 */
export function loadDocument(href: string): void {
  window.location.assign(href)
}
