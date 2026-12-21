/**
 * The mint corner marks that frame a game's cover (reference, Lobby): top left and bottom right, just
 * outside the cover. The parent is positioned.
 */
export function CornerMarks() {
  return (
    <>
      <span
        aria-hidden="true"
        className="border-mint/70 absolute -top-1 -left-1 z-10 sm:-top-2.5 sm:-left-2.5 size-6 border-t-2 border-l-2"
      />
      <span
        aria-hidden="true"
        className="border-mint/70 absolute -right-1 -bottom-1 z-10 sm:-right-2.5 sm:-bottom-2.5 size-6 border-r-2 border-b-2"
      />
    </>
  )
}
