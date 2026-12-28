import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    // Error intentionally swallowed from user-facing UI to avoid leaking internals
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-boundary" role="alert" aria-live="assertive">
          <div className="error-boundary__card">
            <span className="error-boundary__eyebrow">MUNTAL</span>
            <h1 className="error-boundary__title">Something went wrong</h1>
            <p className="error-boundary__desc">
              We ran into an unexpected display error. Reload the page to restore the conference experience.
            </p>
            <button type="button" className="dossier__btn dossier__btn--primary" onClick={this.handleReload}>
              Reload Page
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
