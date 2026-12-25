/** The Toaster mounts eagerly, so the first error toast shows at once. */

import { describe, expect, it } from 'vitest'
import { notifyError } from '@/lib/notify'
import { toastStore } from '@/test/stubs'

describe('notifyError', () => {
  it('shows the error toast on the first failure', () => {
    notifyError('first failure')

    expect(toastStore.errorCalls).toEqual(['first failure'])
  })

  it('shows every failure as its own toast, in order, without a cap', () => {
    const failures = Array.from({ length: 8 }, (_, i) => `failure ${i}`)

    for (const failure of failures) notifyError(failure)

    expect(toastStore.errorCalls).toEqual(failures)
  })
})
