import { Component, type ReactNode } from 'react'

interface BoardErrorBoundaryProps {
  readonly fallback: ReactNode
  readonly children: ReactNode
}

interface BoardErrorBoundaryState {
  readonly failed: boolean
}

/**
 * Catches a failed read only (loading is Suspense's). Retry remounts it with a new `key` after
 * `useDiscardFailedBoardReads`.
 */
export class BoardErrorBoundary extends Component<
  BoardErrorBoundaryProps,
  BoardErrorBoundaryState
> {
  state: BoardErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): BoardErrorBoundaryState {
    return { failed: true }
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
