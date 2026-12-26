import { useCallback } from 'react'
import { useRouter } from 'next/navigation'

export function useAppNavigation(): (href: string) => void {
  const router = useRouter()

  return useCallback((href: string) => router.push(href), [router])
}
