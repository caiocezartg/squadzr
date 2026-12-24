import 'server-only'

/**
 * The Squad Board's server entry point, for a layout or a page that needs the board's list but not the
 * board: `prefetchSquadBoardAndWait` holds the render for it, `prefetchSquadBoard` does not.
 * It stays apart from the `page` entry, which carries the board's client view: a server module that
 * imports a client module puts it in the client JavaScript of every route below it.
 */
export { prefetchSquadBoard, prefetchSquadBoardAndWait } from './prefetch-squad-board'
