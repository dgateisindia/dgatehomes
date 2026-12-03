import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

export default function AdminServiceUnavailable() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: 'var(--color-bg-subtle, #eeeee8)'
      }}
    >
      <section
        role="alert"
        aria-labelledby="admin-unavailable-heading"
        style={{
          width: '100%',
          maxWidth: '480px',
          borderRadius: '20px',
          background: '#ffffff',
          padding: '40px 28px',
          border: '1px solid #e5e7eb',
          boxShadow: '0 8px 30px rgba(0,0,0,0.06)',
          textAlign: 'center',
          boxSizing: 'border-box'
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            margin: '0 auto 20px',
            borderRadius: '50%',
            background: '#fef8e8',
            color: '#a16d00',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <ShieldAlert size={30} aria-hidden="true" />
        </div>

        <h1
          id="admin-unavailable-heading"
          style={{
            fontSize: '1.4rem',
            fontWeight: 800,
            color: 'var(--color-brand-navy, #19134d)',
            margin: '0 0 12px'
          }}
        >
          Admin portal temporarily unavailable
        </h1>

        <p
          style={{
            fontSize: '0.95rem',
            lineHeight: 1.7,
            color: '#64748b',
            margin: '0 0 24px'
          }}
        >
          We are unable to start the secure sign-in service
          right now. Please try again later or contact
          your administrator.
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            width: '100%',
            padding: '13px 16px',
            border: 0,
            borderRadius: '10px',
            background: 'var(--color-brand-navy, #19134d)',
            color: '#ffffff',
            fontWeight: 700,
            cursor: 'pointer',
            marginBottom: '12px'
          }}
        >
          Try Again
        </button>

        <Link
          to="/"
          style={{
            display: 'block',
            color: 'var(--color-brand-navy, #19134d)',
            fontWeight: 600,
            fontSize: '0.9rem',
            padding: '10px',
            textDecoration: 'none'
          }}
        >
          Back to Website
        </Link>
      </section>
    </main>
  );
}
