ALTER TABLE staff_sessions
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS staff_sessions_online
  ON staff_sessions(user_id,last_seen_at DESC,expires_at);

ALTER TABLE webhook_events
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS webhook_events_pending
  ON webhook_events(next_attempt_at,created_at)
  WHERE status IN ('PENDING','FAILED','DELIVERING');
