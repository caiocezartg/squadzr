import { z } from 'zod'

// The languages Squadzr is written in: the client renders them and the server writes its Discord Notices
// in them.
export const localeSchema = z.enum(['en', 'pt-BR'])

export type Locale = z.infer<typeof localeSchema>
