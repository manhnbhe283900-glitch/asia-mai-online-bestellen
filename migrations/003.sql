-- Additive outbox. No replacement of existing sales, settings or print records.
CREATE TABLE IF NOT EXISTS mail_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  event TEXT NOT NULL CHECK(event IN ('pending','accepted','rejected')),
  state TEXT NOT NULL CHECK(state IN ('queued','sending','sent','failed','unknown')),
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_after INTEGER NOT NULL DEFAULT 0,
  message_key TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  error TEXT NOT NULL DEFAULT '',
  UNIQUE(order_id,event)
) STRICT;
CREATE INDEX IF NOT EXISTS mail_queue ON mail_jobs(state,retry_after,id);
-- An interrupted legacy SMTP reservation might already have reached the server.
INSERT INTO mail_jobs(order_id,event,state,attempts,retry_after)
  SELECT id,json_extract(response,'$.status'),
    CASE WHEN mail_attempts>0 OR mail='sending' OR
      (status!='pending' AND json_extract(response,'$.status')='pending') THEN 'unknown' ELSE 'queued' END,
    mail_attempts,retry_after
  FROM sales WHERE mail IN ('queued','sending') AND NOT EXISTS
    (SELECT 1 FROM mail_jobs WHERE order_id=sales.id);
UPDATE sales SET mail='unknown' WHERE mail IN ('queued','sending') AND
  (SELECT state FROM mail_jobs WHERE order_id=sales.id ORDER BY id DESC LIMIT 1)='unknown';
-- Only settings, never order content. Allows rollback without restoring the live database.
CREATE TABLE IF NOT EXISTS release_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), previous TEXT NOT NULL, upgraded TEXT NOT NULL
) STRICT;
