-- The old v1 'orders' table, if present, is deliberately kept intact as an archive.
CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, content TEXT NOT NULL CHECK(json_valid(content))) STRICT;
CREATE TABLE sales (
 id INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT NOT NULL, due TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','accepted','rejected','completed')),
 payload TEXT NOT NULL CHECK(json_valid(payload)), request_key TEXT UNIQUE NOT NULL, digest TEXT NOT NULL, response TEXT NOT NULL,
 mail TEXT NOT NULL DEFAULT 'off', mail_attempts INTEGER NOT NULL DEFAULT 0, retry_after INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX sales_due ON sales(due);
CREATE TABLE print_jobs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER REFERENCES sales(id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('queued','claimed','printed','failed','unknown')),
 created TEXT NOT NULL, claimed TEXT, error TEXT NOT NULL DEFAULT '', original INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX one_original ON print_jobs(order_id) WHERE original=1;
CREATE INDEX jobs_queue ON print_jobs(status,id);
CREATE TABLE media (url TEXT PRIMARY KEY, thumb TEXT NOT NULL, name TEXT NOT NULL, bytes INTEGER NOT NULL) STRICT;
CREATE TABLE sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL, credential TEXT NOT NULL) STRICT;
