-- Migration 034 - Media upload mutation linkage
-- Additive schema migration.
-- Existing media reservations remain unchanged.
-- NULL supports legacy uploads without mutation keys.
-- Never infer linkage using property ID or timestamps.
-- Apply with the authorized migration account only.

ALTER TABLE media_upload_registry
  ADD COLUMN mutation_scope_hash BINARY(32) NULL,
  ADD INDEX idx_media_mutation_scope (mutation_scope_hash),
  ADD CONSTRAINT fk_media_upload_mutation
    FOREIGN KEY (mutation_scope_hash)
    REFERENCES admin_mutation_idempotency (scope_hash)
    ON DELETE RESTRICT
    ON UPDATE RESTRICT;
