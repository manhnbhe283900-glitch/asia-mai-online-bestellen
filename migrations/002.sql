-- Explicit, one-job approval of a delayed ticket. Preserve its original creation time.
ALTER TABLE print_jobs ADD COLUMN released TEXT;
CREATE INDEX sales_status_id ON sales(status, id);
CREATE INDEX jobs_order_id ON print_jobs(order_id, id);
