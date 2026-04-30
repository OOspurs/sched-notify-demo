-- CHECK constraints (ALTER TABLE order: quote, job, notification)

ALTER TABLE "quote"
  ADD CONSTRAINT quote_status_enum
    CHECK (status IN ('open', 'scheduled', 'completed', 'cancelled'));

ALTER TABLE "job"
  ADD CONSTRAINT job_status_enum
    CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  ADD CONSTRAINT job_duration_2h
    CHECK (end_at - start_at = INTERVAL '2 hours'),
  ADD CONSTRAINT job_time_order
    CHECK (start_at < end_at),
  -- ⭐ Headline invariant: no overlapping jobs per technician (HARNESS Layer 1)
  ADD CONSTRAINT job_no_overlap
    EXCLUDE USING gist (
      technician_id WITH =,
      tstzrange(start_at, end_at, '[)') WITH &&
    ) WHERE (status <> 'cancelled' AND deleted_at IS NULL);

ALTER TABLE "notification"
  ADD CONSTRAINT notification_kind_enum
    CHECK (kind IN ('job_assigned', 'job_updated', 'job_completed')),
  ADD CONSTRAINT notification_recipient_type_enum
    CHECK (recipient_type IN ('manager', 'technician'));

-- Partial indexes

CREATE UNIQUE INDEX uq_manager_email_active
  ON "manager" (email)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_technician_email_active
  ON "technician" (email)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_quote_open
  ON "quote" (created_at DESC)
  WHERE status = 'open' AND deleted_at IS NULL;

CREATE INDEX idx_quote_recent_active
  ON "quote" (created_at DESC)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_job_quote_active
  ON "job" (quote_id)
  WHERE status <> 'cancelled' AND deleted_at IS NULL;

CREATE INDEX idx_job_tech_window
  ON "job" (technician_id, start_at)
  WHERE status <> 'cancelled' AND deleted_at IS NULL;

CREATE INDEX idx_job_manager_recent
  ON "job" (manager_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_notification_pending
  ON "notification" (created_at)
  WHERE delivered_at IS NULL;

CREATE INDEX idx_notification_job
  ON "notification" (job_id);

CREATE INDEX idx_notification_recipient
  ON "notification" (recipient_type, recipient_id, created_at DESC);
