
import React from 'react';

export function validateMasterPage(response, expectedPage) {
  if (
    !response ||
    response.success !== true ||
    !Array.isArray(response.data) ||
    !response.pagination
  ) {
    throw new Error('Invalid paginated master data response.');
  }

  const p = response.pagination;

  if (
    !Number.isSafeInteger(p.page) ||
    p.page !== expectedPage ||
    !Number.isSafeInteger(p.limit) ||
    p.limit < 1 ||
    p.limit > 100 ||
    response.data.length > p.limit ||
    typeof p.hasNext !== 'boolean' ||
    typeof p.hasPrevious !== 'boolean' ||
    p.hasPrevious !== (p.page > 1)
  ) {
    throw new Error('Invalid master pagination metadata.');
  }

  return response;
}

export default function MasterPagination({
  page,
  pagination,
  loading,
  error,
  onPageChange
}) {
  const disabled = loading || Boolean(error);

  const buttonStyle = {
    padding: '0.5rem 0.85rem',
    border: '1px solid var(--color-border)',
    borderRadius: '6px',
    background: '#ffffff',
    fontSize: '0.82rem',
    fontWeight: 600
  };

  return (
    <nav
      aria-label="Master data pagination"
      style={{
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'center',
        gap: '0.75rem',
        padding: '1rem',
        flexWrap: 'wrap'
      }}
    >
      <button
        type="button"
        disabled={disabled || page <= 1}
        onClick={() => onPageChange(page - 1)}
        style={buttonStyle}
      >
        Previous
      </button>

      <span
        aria-live="polite"
        style={{ fontSize: '0.85rem', fontWeight: 600 }}
      >
        Page {page}
      </span>

      <button
        type="button"
        disabled={
          disabled ||
          !pagination ||
          pagination.page !== page ||
          !pagination.hasNext
        }
        onClick={() => onPageChange(page + 1)}
        style={buttonStyle}
      >
        Next
      </button>
    </nav>
  );
}
