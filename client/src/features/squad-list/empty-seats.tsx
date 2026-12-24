import { SquadCardRail } from './squad-card-rail'

/**
 * The seats of a Squad nobody has opened yet, stacked as a Squad's rail stacks them; the ones that do not
 * fit are the `+N`. Decorative: the text beside it says there is no Squad.
 */
export function EmptySeats({ count }: { readonly count: number }) {
  return (
    <span aria-hidden="true" className="flex [--color-squad-cut:var(--color-menu)]">
      <SquadCardRail
        rail={{
          viewer: null,
          slots: Array.from({ length: count }, () => ({ kind: 'vacant' })),
          extra: 0,
        }}
        seat="none"
        hoverViewer={null}
        arriving={[]}
        arrivalId={null}
        size={44}
      />
    </span>
  )
}
