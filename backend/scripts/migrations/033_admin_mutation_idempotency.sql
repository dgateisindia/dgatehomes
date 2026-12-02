
-- Migration 033 - Administrator mutation idempotency
-- Issue: API-10
-- Additive schema only.
-- Apply with a dedicated migration account after review.
-- No application account DDL privileges are required.

CREATE TABLE admin_mutation_idempotency (
  scope_hash BINARY(32) NOT NULL,
  request_fingerprint BINARY(32) NOT NULL,
  operation VARCHAR(100)
    CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  state ENUM('pending', 'completed')
    NOT NULL DEFAULT 'pending',
  receipt_json LONGTEXT
    CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
  created_at TIMESTAMP NOT NULL
    DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL DEFAULT NULL,

  PRIMARY KEY (scope_hash),

  KEY idx_admin_mutation_completed (
    state, completed_at
  ),

  CONSTRAINT chk_admin_mutation_receipt
    CHECK (
      receipt_json IS NULL
      OR JSON_VALID(receipt_json)
    ),

  CONSTRAINT chk_admin_mutation_state
    CHECK (
      (
        state = 'pending'
        AND receipt_json IS NULL
        AND completed_at IS NULL
      )
      OR
      (
        state = 'completed'
        AND receipt_json IS NOT NULL
        AND completed_at IS NOT NULL
      )
    )
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
