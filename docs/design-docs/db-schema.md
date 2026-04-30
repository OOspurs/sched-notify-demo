# Database Schema

> Engine: Postgres 16 · Generated reference of the runtime DDL.
> Authoritative source: `prisma/schema.prisma` + hand-written migrations under `prisma/migrations/`.
> Design rationale: [ARCHITECTURE.md](../../ARCHITECTURE.md), [HARNESS.md](../../HARNESS.md).

---

## Extensions

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
-- gen_random_uuid() is built into Postgres 13+; no pgcrypto needed.
```

---

## Tables

### `manager`

```sql
CREATE TABLE manager (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(255) NOT NULL,
  email       VARCHAR(255) NOT NULL,
  features    JSONB,
  created_by  UUID,
  updated_by  UUID,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  deleted_at  TIMESTAMPTZ
);

CREATE UNIQUE INDEX uq_manager_email_active
  ON manager (email)
  WHERE deleted_at IS NULL;
```

### `technician`

```sql
CREATE TABLE technician (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(255) NOT NULL,
  email       VARCHAR(255) NOT NULL,
  features    JSONB,
  created_by  UUID,
  updated_by  UUID,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  deleted_at  TIMESTAMPTZ
);

CREATE UNIQUE INDEX uq_technician_email_active
  ON technician (email)
  WHERE deleted_at IS NULL;
```

### `quote`

```sql
CREATE TABLE quote (
  id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  title         VARCHAR(255) NOT NULL,
  description   TEXT,
  customer_name VARCHAR(255),
  status        VARCHAR(20)  NOT NULL DEFAULT 'open',
  features      JSONB,
  created_by    UUID,
  updated_by    UUID,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  deleted_at    TIMESTAMPTZ,

  CONSTRAINT quote_status_enum
    CHECK (status IN ('open', 'scheduled', 'completed', 'cancelled'))
);

-- Dispatch view — list unscheduled quotes
CREATE INDEX idx_quote_open
  ON quote (created_at DESC)
  WHERE status = 'open' AND deleted_at IS NULL;

-- Recent active quotes (any non-cancelled state)
CREATE INDEX idx_quote_recent_active
  ON quote (created_at DESC)
  WHERE deleted_at IS NULL;
```

### `job`

```sql
CREATE TABLE job (
  id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id       UUID         NOT NULL REFERENCES quote(id)      ON DELETE RESTRICT,
  technician_id  UUID         NOT NULL REFERENCES technician(id) ON DELETE RESTRICT,
  manager_id     UUID         NOT NULL REFERENCES manager(id)    ON DELETE RESTRICT,
  start_at       TIMESTAMPTZ  NOT NULL,
  end_at         TIMESTAMPTZ  NOT NULL,
  status         VARCHAR(20)  NOT NULL DEFAULT 'scheduled',
  features       JSONB,
  revision       INT          NOT NULL DEFAULT 0,
  created_by     UUID,
  updated_by     UUID,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  deleted_at     TIMESTAMPTZ,

  CONSTRAINT job_status_enum
    CHECK (status IN ('scheduled', 'completed', 'cancelled')),

  CONSTRAINT job_duration_2h
    CHECK (end_at - start_at = INTERVAL '2 hours'),

  CONSTRAINT job_time_order
    CHECK (start_at < end_at),

  -- ⭐ Headline invariant: no overlapping jobs per technician.
  CONSTRAINT job_no_overlap
    EXCLUDE USING gist (
      technician_id WITH =,
      tstzrange(start_at, end_at, '[)') WITH &&
    ) WHERE (status <> 'cancelled' AND deleted_at IS NULL)
);

-- One non-cancelled job per quote
CREATE UNIQUE INDEX uq_job_quote_active
  ON job (quote_id)
  WHERE status <> 'cancelled' AND deleted_at IS NULL;

-- Technician's calendar
CREATE INDEX idx_job_tech_window
  ON job (technician_id, start_at)
  WHERE status <> 'cancelled' AND deleted_at IS NULL;

-- Manager's assignment history
CREATE INDEX idx_job_manager_recent
  ON job (manager_id, created_at DESC)
  WHERE deleted_at IS NULL;
```

### `notification`

```sql
CREATE TABLE notification (
  id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  kind               VARCHAR(50)  NOT NULL,
  recipient_type     VARCHAR(20)  NOT NULL,
  recipient_id       UUID         NOT NULL,            -- polymorphic; FK enforced at app layer
  job_id             UUID         NOT NULL REFERENCES job(id) ON DELETE CASCADE,
  payload            JSONB        NOT NULL,
  delivered_at       TIMESTAMPTZ,
  delivery_attempts  INT          NOT NULL DEFAULT 0,
  last_error         TEXT,
  created_by         UUID,
  updated_by         UUID,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  CONSTRAINT notification_kind_enum
    CHECK (kind IN ('job_assigned', 'job_updated', 'job_completed')),

  CONSTRAINT notification_recipient_type_enum
    CHECK (recipient_type IN ('manager', 'technician'))
);

-- Outbox dispatch (worker query): pending notifications, oldest first.
-- Worker uses: SELECT id FROM notification WHERE delivered_at IS NULL
--              ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 50;
CREATE INDEX idx_notification_pending
  ON notification (created_at)
  WHERE delivered_at IS NULL;

CREATE INDEX idx_notification_job
  ON notification (job_id);

CREATE INDEX idx_notification_recipient
  ON notification (recipient_type, recipient_id, created_at DESC);
```

---

## Migration Layout

```
prisma/migrations/
├── 0001_extensions/migration.sql       -- CREATE EXTENSION btree_gist
├── 0002_init/migration.sql             -- Prisma-generated tables, FKs, basic indexes
└── 0003_constraints/migration.sql      -- CHECK, EXCLUDE, partial indexes (hand-written)
```

Hand-written migrations exist because Prisma's schema language does not express
`CREATE EXTENSION`, `EXCLUDE USING GIST`, or partial indexes with `WHERE`.
`updated_at` is maintained by Prisma's `@updatedAt`; state-machine and `quote.status` sync
are enforced in the service layer (see [HARNESS.md](../../HARNESS.md) Layer 1 — "What lives in DB vs application").
The `prisma migrate diff --exit-code` step in CI catches drift between `schema.prisma` and the live DB.
