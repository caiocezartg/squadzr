const IGDB_IMAGE_BASE_URL = 'https://images.igdb.com/igdb/image/upload'

/** The IGDB image sizes the catalog stores: two cover sizes and two 16:9 screenshot sizes. */
export type IgdbImageSize = 'cover_big_2x' | 'cover_small_2x' | 'screenshot_huge' | 'screenshot_med'

export function igdbImageUrl(imageId: string, size: IgdbImageSize): string {
  return `${IGDB_IMAGE_BASE_URL}/t_${size}/${imageId}.jpg`
}
