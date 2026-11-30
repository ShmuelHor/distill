import { Component, type ReactNode } from 'react'
import i18n from '../i18n'

/** Also catches a part of the app that could not be loaded. The batch is already stored. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" style={{ padding: 32, textAlign: 'center' }}>
        <p>{i18n.t('error.boundary')}</p>
        <button style={{ minHeight: 44, padding: '0 24px', font: 'inherit' }} onClick={() => location.reload()}>
          {i18n.t('actions.retry')}
        </button>
      </div>
    )
  }
}
