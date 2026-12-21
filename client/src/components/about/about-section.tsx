import type { ReactNode } from 'react'

interface AboutSectionProps {
  /** The section's place on the page, from 0, shown as its mono number. */
  readonly index: number
  readonly title: string
  readonly children: ReactNode
}

/**
 * One section of the About page: its number and title, then its content. From 1024px the title sits in
 * a column of its own, beside the content; below, it sits above it. A hairline opens each section.
 */
export function AboutSection({ index, title, children }: AboutSectionProps) {
  return (
    <section className="px-4 sm:px-6">
      <div className="mx-auto grid max-w-310 gap-6 py-12 shadow-[inset_0_1px_0_var(--color-line)] sm:py-16 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-14">
        <div className="flex flex-col gap-3">
          <span aria-hidden="true" className="font-mono text-muted text-xs font-bold">
            {String(index + 1).padStart(2, '0')}
          </span>
          <h2 className="font-display text-text text-[30px] leading-none font-black text-balance uppercase sm:text-[36px]">
            {title}
          </h2>
        </div>
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
      </div>
    </section>
  )
}

/** A paragraph of the About page's running text, kept to a readable measure. */
export function AboutParagraph({ children }: { readonly children: ReactNode }) {
  return (
    <p className="text-text-2 max-w-[62ch] text-[15px]/[1.65] sm:text-base/[1.7]">{children}</p>
  )
}
