import AdminServiceUnavailable from './AdminServiceUnavailable';
import React from 'react';
import { Navigate, Link } from 'react-router-dom';
import { ShieldAlert, LogOut, ArrowLeft, Loader2 } from 'lucide-react';
import { useAdminAuth } from '../../hooks/useAdminAuth';
import { isClerkConfigured } from '../../config/clerk';
import PrimaryButton from '../common/PrimaryButton';
import Container from '../common/Container';

function ClerkNotConfiguredCard() {
  return <AdminServiceUnavailable />;
}

function AdminProtectedInner({ children }) {
  const {
    isLoaded,
    isSignedIn,
    loading,
    authorized,
    forbidden,
    error,
    adminProfile,
    signOut,
    status,
    refetch,
    sessionId
  } = useAdminAuth();

  // 1. Initial authentication loading state
  if (!isLoaded || loading) {
    return (
      <div style={{ minHeight: '75vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem' }}>
        <Loader2 size={36} style={{ color: 'var(--color-yellow-primary)', animation: 'spin 1s linear infinite' }} />
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.92rem', fontWeight: '600' }}>
          Verifying administrator credentials...
        </p>
        <style>{`
          @keyframes spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    );
  }

  // 2. Redirect unauthenticated users to /admin/login
  if (!isSignedIn) {
    return <Navigate to="/admin/login" replace />;
  }

  // 3. User authenticated with Clerk, but not authorized in MySQL admin_profiles or inactive (HTTP 403)
  if (!authorized || !adminProfile) {
    return (
      <Container style={{ paddingTop: '5rem', paddingBottom: '5rem' }}>
        <div
          style={{
            maxWidth: '560px',
            margin: '0 auto',
            backgroundColor: 'var(--color-white)',
            borderRadius: 'var(--radius-xl)',
            border: '1px solid #fee2e2',
            padding: '2.5rem',
            boxShadow: 'var(--shadow-md)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '60px',
              height: '60px',
              borderRadius: '50%',
              backgroundColor: '#fee2e2',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem',
            }}
          >
            <ShieldAlert size={32} />
          </div>

          <h2 style={{ fontSize: '1.45rem', fontWeight: '800', color: 'var(--color-black-heading)', marginBottom: '0.75rem' }}>
    {forbidden
      ? 'Access Denied'
      : status === 'expired'
        ? 'Session Expired'
        : 'Authorization Unavailable'}
  </h2>

          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.95rem', lineHeight: '1.6', marginBottom: '1.5rem' }}>
            {forbidden
    ? 'Your account does not have an active administrator profile.'
    : status === 'expired'
      ? 'Your session is no longer valid. Please sign in again.'
      : 'Administrator access could not be verified. Please retry.'}
          </p>

          <div
            style={{
              backgroundColor: 'var(--color-bg-subtle)',
              padding: '1rem',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              marginBottom: '1.75rem',
              textAlign: 'left',
              fontSize: '0.85rem',
            }}
          >
            <div style={{ color: 'var(--color-text-muted)', marginBottom: '0.35rem' }}>Authorization Error:</div>
            <div style={{ color: '#b91c1c', fontWeight: '600' }}>
              {error || 'Administrator access has not been verified.'}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
    type="button"
    onClick={refetch}
    style={{
      padding: '0.65rem 1.25rem',
      backgroundColor: 'var(--color-brand-amber)',
      color: 'var(--color-black)',
      borderRadius: 'var(--radius-md)',
      fontWeight: '700',
      border: 'none',
      cursor: 'pointer'
    }}
  >
    Retry Authorization
  </button>

  <Link
    to="/admin/login"
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      padding: '0.65rem 1.25rem',
      border: '1px solid var(--color-border)',
      borderRadius: 'var(--radius-md)',
      color: 'var(--color-black)',
      fontWeight: '700',
      fontSize: '0.88rem',
      textDecoration: 'none'
    }}
  >
    Switch Account
  </Link>

  <button
    onClick={() => signOut({ redirectUrl: '/admin/login' })}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.65rem 1.25rem',
                backgroundColor: 'var(--color-black)',
                color: 'var(--color-white)',
                borderRadius: 'var(--radius-md)',
                fontWeight: '700',
                fontSize: '0.88rem',
                cursor: 'pointer',
                border: 'none',
              }}
            >
              <LogOut size={16} /> Sign Out of Clerk
            </button>

            <Link
              to="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.65rem 1.25rem',
                backgroundColor: 'var(--color-bg-subtle)',
                color: 'var(--color-black)',
                borderRadius: 'var(--radius-md)',
                fontWeight: '700',
                fontSize: '0.88rem',
                border: '1px solid var(--color-border)',
                textDecoration: 'none',
              }}
            >
              <ArrowLeft size={16} /> Public Website
            </Link>
          </div>
        </div>
      </Container>
    );
  }

  // 4. Authorized administrator
  return (
    <React.Fragment key={sessionId}>
      {typeof children === 'function'
        ? children({ adminProfile })
        : children}
    </React.Fragment>
  );
}

export default function AdminProtectedRoute({ children }) {
  if (!isClerkConfigured) {
    return <ClerkNotConfiguredCard />;
  }

  return <AdminProtectedInner>{children}</AdminProtectedInner>;
}
