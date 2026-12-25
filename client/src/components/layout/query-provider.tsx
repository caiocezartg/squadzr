'use client'

import { useState } from 'react'
import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { getQueryClient } from '@/lib/query-client'

/** Mounted in the root layout so the shell and the routes read one cache. */
export function QueryProvider({ children }: { readonly children: ReactNode }) {
  const [queryClient] = useState(getQueryClient)

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
