
import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserButton } from '@clerk/clerk-react';
import { useAdminAuth } from '../../hooks/useAdminAuth';

export default function AdminAccountChooser() {
  const {
    user,
    adminProfile,
    authorized,
    loading,
    status,
    error,
    signOut,
    refetch
  } = useAdminAuth();

  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState(null);
  const switchLock = useRef(false);

  async function switchAccount() {
    if (switchLock.current) return;

    switchLock.current = true;
    setSwitching(true);
    setSwitchError(null);

    try {
      await signOut({
        redirectUrl: '/admin/login'
      });

    } catch {
      setSwitchError(
        'Unable to sign out. Please retry.'
      );
    } finally {
      switchLock.current = false;
      setSwitching(false);
    }
  }

  const email =
    user?.primaryEmailAddress?.emailAddress ||
    'Current Clerk account';

  const canContinue =
    authorized &&
    Boolean(adminProfile) &&
    !loading &&
    !switching;

  const heading = loading
    ? 'Verifying Administrator'
    : canContinue
      ? 'Administrator Verified'
      : status === 'forbidden'
        ? 'Access Denied'
        : status === 'expired'
          ? 'Session Expired'
          : 'Authorization Unavailable';

  const buttonStyle = {
    padding: '0.8rem 1rem',
    borderRadius: '8px',
    border: '1px solid #e2e8f0',
    fontSize: '0.88rem',
    fontWeight: 700,
    textAlign: 'center',
    textDecoration: 'none',
    cursor: 'pointer'
  };

  return (
    <main style={{
      minHeight: '100vh',
      background: 'var(--color-brand-navy)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1.5rem'
    }}>
      <section style={{
        width: '100%',
        maxWidth: '460px',
        background: '#ffffff',
        borderRadius: '18px',
        padding: '2rem',
        boxShadow: '0 20px 45px rgba(0,0,0,0.22)'
      }}>
        <p style={{
          color: '#64748b',
          fontWeight: 700,
          fontSize: '0.8rem'
        }}>
          DGATE HOMES ADMIN PORTAL
        </p>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          margin: '1rem 0'
        }}>
          <UserButton
            afterSwitchSessionUrl="/admin/login"
          />

          <div style={{
            minWidth: 0,
            overflowWrap: 'anywhere'
          }}>
            <strong>{email}</strong>

            <p style={{
              color: '#64748b',
              fontSize: '0.85rem',
              marginTop: '4px'
            }}>
              Current Gmail / Clerk account
            </p>
          </div>
        </div>

        <h1 style={{
          fontSize: '1.45rem',
          color: '#172033',
          margin: '1.25rem 0 0.75rem'
        }}>
          {heading}
        </h1>

        <p aria-live="polite" style={{
          fontSize: '0.92rem',
          color: '#475569',
          lineHeight: 1.6
        }}>
          {loading
            ? 'Checking your administrator permissions.'
            : canContinue
              ? 'Your administrator account is authorized.'
              : error || 'Administrator access is not verified.'}
        </p>

        {switchError && (
          <p role="alert" style={{
            color: '#b91c1c',
            marginTop: '12px'
          }}>
            {switchError}
          </p>
        )}

        <div style={{
          display: 'grid',
          gap: '12px',
          marginTop: '1.5rem'
        }}>
          {canContinue && (
            <Link
              to="/admin"
              style={{
                ...buttonStyle,
                color: '#ffffff',
                background: '#171052'
              }}
            >
              Continue to Dashboard
            </Link>
          )}

          {!canContinue && !loading && (
            <button
              type="button"
              onClick={refetch}
              disabled={switching}
              style={{
                ...buttonStyle,
                color: '#171052',
                background: '#f8fafc'
              }}
            >
              Retry Authorization
            </button>
          )}

          <button
            type="button"
            onClick={switchAccount}
            disabled={switching}
            style={{
              ...buttonStyle,
              background: '#ffffff',
              color: '#171052'
            }}
          >
            {switching
              ? 'Signing Out...'
              : 'Sign Out & Use Another Account'}
          </button>

          <Link to="/" style={{
            textAlign: 'center',
            color: '#64748b',
            fontSize: '0.85rem'
          }}>
            Back to Public Website
          </Link>
        </div>
      </section>
    </main>
  );
}
