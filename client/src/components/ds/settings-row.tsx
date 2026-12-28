import type { ReactNode } from 'react'

interface SettingsRowProps {
  /** Names the elements a control points at: `<id>-name` and `<id>-description`. */
  readonly id: string
  readonly name: string
  readonly description: ReactNode
  /** What changes the setting, on the right. */
  readonly control?: ReactNode
  /** What goes under the row at its full width. */
  readonly children?: ReactNode
}

/** One setting: its name, a line about it and its control. The list around the rows draws the lines. */
export function SettingsRow({ id, name, description, control, children }: SettingsRowProps) {
  return (
    <section
      aria-labelledby={`${id}-name`}
      className="relative grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 py-4.5"
    >
      <div>
        <h2 id={`${id}-name`} className="text-base/6 font-semibold">
          {name}
        </h2>
        <div id={`${id}-description`} className="text-text-3 mt-0.5 text-sm/5.25">
          {description}
        </div>
      </div>
      {control}
      {children}
    </section>
  )
}
