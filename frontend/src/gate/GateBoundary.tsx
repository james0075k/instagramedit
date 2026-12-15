import { Component, type ReactNode } from 'react'

interface Props {
  onError(): void
  children: ReactNode
}

/** Catches a failed lazy load of the follow gate so it can never crash the editor. */
export class GateBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onError()
    this.setState({ failed: false })
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}
