import React from 'react';

const styles = {
  page: {
    minHeight: '100vh',
    display: 'grid',
    placeItems: 'center',
    padding: '24px',
    boxSizing: 'border-box',
    backgroundColor: 'var(--color-brand-beige, #ecebe4)',
    color: '#17134c'
  },
  card: {
    width: '100%',
    maxWidth: '520px',
    boxSizing: 'border-box',
    padding: 'clamp(24px, 5vw, 40px)',
    backgroundColor: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '18px',
    boxShadow: '0 12px 40px rgba(0, 0, 0, 0.08)',
    textAlign: 'center'
  },
  icon: {
    display: 'grid',
    placeItems: 'center',
    width: '60px',
    height: '60px',
    margin: '0 auto 20px',
    borderRadius: '50%',
    backgroundColor: '#fef3c7',
    color: '#92400e',
    fontSize: '28px',
    fontWeight: 800
  },
  brand: {
    margin: '0 0 12px',
    fontSize: '13px',
    fontWeight: 800,
    letterSpacing: '1px'
  },
  heading: {
    margin: '0 0 12px',
    fontSize: 'clamp(24px, 5vw, 30px)',
    lineHeight: 1.25,
    fontWeight: 800
  },
  description: {
    margin: '0 0 16px',
    fontSize: '15px',
    lineHeight: 1.7,
    color: '#475569'
  },
  warning: {
    margin: '0 0 24px',
    fontSize: '13px',
    lineHeight: 1.6,
    color: '#475569'
  },
  reload: {
    display: 'block',
    width: '100%',
    minHeight: '48px',
    padding: '12px 16px',
    border: '1px solid #17134c',
    borderRadius: '9px',
    backgroundColor: '#17134c',
    color: '#ffffff',
    fontWeight: 700,
    fontSize: '15px',
    cursor: 'pointer'
  },
  home: {
    display: 'block',
    marginTop: '12px',
    padding: '12px 16px',
    border: '1px solid #cbd5e1',
    borderRadius: '9px',
    color: '#17134c',
    fontWeight: 700,
    fontSize: '14px',
    textDecoration: 'none'
  }
};

export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);

    this.state = {
      hasError: false
    };
  }

  static getDerivedStateFromError() {
    return {
      hasError: true
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main
        style={styles.page}
        aria-labelledby="app-error-title"
        data-testid="app-error-fallback"
      >
        <section style={styles.card}>
          <div style={styles.icon} aria-hidden="true">
            !
          </div>

          <p style={styles.brand}>
            DGATE HOMES
          </p>

          <div role="alert">
            <h1
              id="app-error-title"
              style={styles.heading}
            >
              Something went wrong
            </h1>

            <p style={styles.description}>
              An unexpected error prevented this page
              from loading correctly.
            </p>
          </div>

          <p style={styles.warning}>
            Unsaved changes may be lost.
            Please check the status of any interrupted
            operation before submitting it again.
          </p>

          <button
            type="button"
            style={styles.reload}
            onClick={() => window.location.reload()}
          >
            Reload Page
          </button>

          <a href="/" style={styles.home}>
            Return to Homepage
          </a>
        </section>
      </main>
    );
  }
}
