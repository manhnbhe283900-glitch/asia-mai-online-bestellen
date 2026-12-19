-- Only a digest of the persistent station credential is stored here.
CREATE TABLE IF NOT EXISTS main_device (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1), device_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, credential TEXT NOT NULL, last_seen INTEGER
) STRICT;
CREATE TABLE IF NOT EXISTS print_contact (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1), last_seen INTEGER NOT NULL,
  printer TEXT NOT NULL, ready_seen INTEGER
) STRICT;
-- Separate recipient and lifecycle from customer confirmations in mail_jobs.
CREATE TABLE IF NOT EXISTS owner_mail (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER REFERENCES sales(id) ON DELETE CASCADE,
  event TEXT NOT NULL CHECK(event IN ('new','reminder','test')),
  state TEXT NOT NULL CHECK(state IN ('awaiting','queued','sending','sent','failed','unknown','skipped')),
  station TEXT, created INTEGER NOT NULL, retry_after INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '',
  message_key TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  UNIQUE(order_id,event),
  CHECK((event='test')=(order_id IS NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS owner_mail_due ON owner_mail(state,retry_after);
CREATE INDEX IF NOT EXISTS scheduled_pending ON sales(due) WHERE status='pending';
