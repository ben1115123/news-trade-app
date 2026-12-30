import { Component, type ReactNode } from 'react'

/** One broken page shows this card instead of a blank app; the tab bar keeps working. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  // Going somewhere else (Back from a game, another tab) clears the error.
  reset = () => this.state.error && this.setState({ error: null })
  componentDidMount() {
    window.addEventListener('hashchange', this.reset)
  }
  componentWillUnmount() {
    window.removeEventListener('hashchange', this.reset)
  }

  componentDidCatch(error: Error) {
    console.error('Page crashed:', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="glass bot-card" role="alert" style={{ marginTop: 16 }}>
        <h2 className="h2">This page couldn't be shown</h2>
        <p className="sub">Your data is fine. Reload to try again, or open another tab.</p>
        <button className="btn btn--ghost btn--wide" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
